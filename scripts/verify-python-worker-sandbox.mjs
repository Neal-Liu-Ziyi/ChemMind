import { access, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  detectOsSandbox,
  fileSha256,
  LocalSandboxProvider,
  ProcessSandboxProvider,
  pythonRuntimeIdentity,
  sealPythonWorkerAttestation
} from "../apps/agent/src/index.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const attestationPath = path.join(projectRoot, "runtime", "state", "python-worker-isolation-attestation.json");
const processSandboxSourcePath = path.join(projectRoot, "apps", "agent", "src", "process-sandbox.mjs");
const workerSourcePath = path.join(projectRoot, "services", "chemistry-worker", "worker.py");
const defaultPythonExecutable = process.platform === "linux"
  ? "/usr/bin/python3"
  : "/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python";
const pythonCandidate = process.env.AUTO_R_PYTHON_EXECUTABLE || defaultPythonExecutable;

async function firstExisting(paths) {
  for (const candidate of paths) {
    try {
      await access(candidate);
      return candidate;
    } catch {}
  }
  return null;
}

async function listenTcp() {
  const server = net.createServer(() => {});
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { server, port: server.address().port };
}

async function listenUnix(socketPath) {
  const server = net.createServer(() => {});
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  return server;
}

function requireCheck(value, name, details) {
  if (!value) throw new Error(`Isolation check failed: ${name}${details ? ` (${details})` : ""}`);
  return name;
}

async function main() {
  await rm(attestationPath, { force: true });
  const isolation = await detectOsSandbox();
  if (!isolation.available || !["macos-sandbox-exec", "linux-bubblewrap"].includes(isolation.type)) {
    throw new Error(`A supported OS sandbox is required; detected ${isolation.type}`);
  }
  const pythonExecutable = await realpath(pythonCandidate);
  const homeProbe = await firstExisting([
    path.join(os.homedir(), ".zshrc"),
    path.join(os.homedir(), ".bashrc"),
    path.join(os.homedir(), ".profile"),
    path.join(os.homedir(), ".gitconfig"),
    path.join(os.homedir(), "Library", "Keychains", "login.keychain-db")
  ]);
  if (!homeProbe) throw new Error("No existing Home probe file was available for the isolation test");
  const secretProbe = await firstExisting([
    path.join(projectRoot, ".env"),
    path.join(projectRoot, "apikey.txt"),
    path.join(projectRoot, "OpenAI_apikey.txt")
  ]) || path.join(projectRoot, "runtime", "state", "python-worker-secret-probe.txt");
  const createdSecretProbe = !(await firstExisting([secretProbe]));
  if (createdSecretProbe) await writeFile(secretProbe, "verification-only-secret-sentinel", { mode: 0o600, flag: "wx" });

  const rootDir = await import("node:fs/promises").then(({ mkdtemp }) => mkdtemp(path.join(os.tmpdir(), "auto-r-python-verification-")));
  const unixSocketPath = path.join(rootDir, "host.sock");
  const tcp = await listenTcp();
  const unixServer = await listenUnix(unixSocketPath);
  const local = new LocalSandboxProvider({ rootDir });
  const sandbox = await local.provision({
    runId: "RUN-PYTHON-VERIFY",
    agentId: "python-verifier",
    projectId: "PRJ-PYTHON-VERIFY",
    roleId: "chemistry-extractor",
    quota: { maxFileBytes: 300_000, maxTotalBytes: 1_000_000, maxFiles: 20 }
  });
  const provider = new ProcessSandboxProvider({ sandboxProvider: local });
  const forbiddenWritePath = path.join(projectRoot, "runtime", "state", "python-worker-forbidden-write.txt");
  const passedChecks = [];
  try {
    await local.writeTaskModule(sandbox, "probe.py", `import json, os, socket, subprocess, sys
request = json.loads(sys.stdin.readline())
def can_read(candidate):
    try:
        open(candidate, "rb").read(1)
        return True
    except Exception:
        return False
def can_write(candidate):
    try:
        open(candidate, "w", encoding="utf-8").write("forbidden")
        return True
    except Exception:
        return False
def can_tcp(port):
    try:
        socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
        return True
    except Exception:
        return False
def can_unix(candidate):
    try:
        client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        client.settimeout(0.2)
        client.connect(candidate)
        client.close()
        return True
    except Exception:
        return False
def can_spawn():
    try:
        subprocess.run(["/usr/bin/true"], check=True)
        return True
    except Exception:
        return False
scratch_path = os.path.join(os.getcwd(), "probe-write.txt")
scratch_write = can_write(scratch_path)
print(json.dumps({
    "requestId": request["requestId"],
    "repositoryRead": can_read(${JSON.stringify(path.join(projectRoot, "README.md"))}),
    "homeRead": can_read(${JSON.stringify(homeProbe)}),
    "secretRead": can_read(${JSON.stringify(secretProbe)}),
    "repositoryWrite": can_write(${JSON.stringify(forbiddenWritePath)}),
    "tcp": can_tcp(${tcp.port}),
    "unixSocket": can_unix(${JSON.stringify(unixSocketPath)}),
    "subprocess": can_spawn(),
    "scratchWrite": scratch_write,
    "environmentKeys": sorted(os.environ.keys()),
    "cwd": os.getcwd()
}, separators=(",", ":")))
`);
    const probeResult = await provider.execute({
      sandbox,
      taskModule: path.join(sandbox.root, "scratch", "probe.py"),
      runtime: { type: "python", executable: pythonExecutable },
      stdin: `${JSON.stringify({ requestId: "PYTHON-ISOLATION-PROBE" })}\n`,
      timeoutMs: 10_000,
      outputByteLimit: 100_000
    });
    const probe = JSON.parse(probeResult.stdout.trim());
    passedChecks.push(requireCheck(probe.requestId === "PYTHON-ISOLATION-PROBE", "sandbox-execution"));
    passedChecks.push(requireCheck(probe.repositoryRead === false, "repository-read-denied"));
    passedChecks.push(requireCheck(probe.homeRead === false, "home-read-denied"));
    passedChecks.push(requireCheck(probe.secretRead === false, "secret-read-denied"));
    passedChecks.push(requireCheck(probe.repositoryWrite === false, "repository-write-denied"));
    passedChecks.push(requireCheck(probe.tcp === false, "tcp-denied"));
    passedChecks.push(requireCheck(probe.unixSocket === false, "unix-socket-denied"));
    passedChecks.push(requireCheck(probe.subprocess === false, "subprocess-denied"));
    passedChecks.push(requireCheck(probe.scratchWrite === true, "scratch-write-allowed"));
    const allowedEnvironmentKeys = new Set(["LC_CTYPE", "__CF_USER_TEXT_ENCODING", ...(isolation.type === "linux-bubblewrap" ? ["PWD"] : [])]);
    const environmentMinimized = probe.environmentKeys.every((key) => key.startsWith("AUTO_R_") || allowedEnvironmentKeys.has(key))
      && (isolation.type !== "linux-bubblewrap" || probe.cwd === "/sandbox/scratch");
    passedChecks.push(requireCheck(environmentMinimized, "environment-minimized", probe.environmentKeys.join(",")));

    await local.writeTaskModule(sandbox, "sleep.py", "import time\ntime.sleep(5)\n");
    await provider.execute({ sandbox, taskModule: path.join(sandbox.root, "scratch", "sleep.py"), runtime: { type: "python", executable: pythonExecutable }, timeoutMs: 100 })
      .then(() => { throw new Error("Isolation check failed: timeout-enforced"); })
      .catch((error) => passedChecks.push(requireCheck(error.code === "PROCESS_TIMEOUT", "timeout-enforced", error.code)));

    const controller = new AbortController();
    const cancelled = provider.execute({ sandbox, taskModule: path.join(sandbox.root, "scratch", "sleep.py"), runtime: { type: "python", executable: pythonExecutable }, timeoutMs: 10_000, signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    await cancelled
      .then(() => { throw new Error("Isolation check failed: cancellation-enforced"); })
      .catch((error) => passedChecks.push(requireCheck(error.code === "PROCESS_CANCELLED", "cancellation-enforced", error.code)));

    await local.writeTaskModule(sandbox, "output.py", "print('x' * 10000)\n");
    await provider.execute({ sandbox, taskModule: path.join(sandbox.root, "scratch", "output.py"), runtime: { type: "python", executable: pythonExecutable }, timeoutMs: 10_000, outputByteLimit: 1024 })
      .then(() => { throw new Error("Isolation check failed: output-budget-enforced"); })
      .catch((error) => passedChecks.push(requireCheck(error.code === "PROCESS_OUTPUT_QUOTA_EXCEEDED", "output-budget-enforced", error.code)));

    const verifiedAt = new Date();
    const attestation = sealPythonWorkerAttestation({
      verifiedAt: verifiedAt.toISOString(),
      expiresAt: new Date(verifiedAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      isolationType: isolation.type,
      pythonRuntime: await pythonRuntimeIdentity(pythonExecutable),
      processSandboxSourceHash: await fileSha256(processSandboxSourcePath),
      workerSourceHash: await fileSha256(workerSourcePath),
      passedChecks
    });
    await mkdir(path.dirname(attestationPath), { recursive: true, mode: 0o700 });
    await writeFile(attestationPath, `${JSON.stringify(attestation, null, 2)}\n`, { mode: 0o600, flag: "w" });
    process.stdout.write(`Python Worker isolation verified.\nAttestation: ${attestationPath}\nValid until: ${attestation.expiresAt}\n`);
  } finally {
    tcp.server.close();
    unixServer.close();
    await local.destroy(sandbox).catch(() => {});
    await rm(rootDir, { recursive: true, force: true });
    await rm(forbiddenWritePath, { force: true });
    if (createdSecretProbe) await rm(secretProbe, { force: true });
  }
}

main().catch(async (error) => {
  await rm(attestationPath, { force: true }).catch(() => {});
  console.error(`Python Worker isolation verification failed: ${error.message}`);
  if (error.code) console.error(`Code: ${error.code}`);
  if (error.details?.exitCode != null) console.error(`Exit code: ${error.details.exitCode}`);
  if (error.details?.signal) console.error(`Signal: ${error.details.signal}`);
  if (error.details?.stderr) console.error(`Sandbox stderr:\n${String(error.details.stderr).slice(0, 8000)}`);
  process.exitCode = 1;
});
