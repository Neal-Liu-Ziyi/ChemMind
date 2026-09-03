import { access, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  detectOsSandbox,
  fileSha256,
  pythonRuntimeIdentity,
  validatePythonWorkerAttestation
} from "@auto-r/agent";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const attestationPath = path.join(projectRoot, "runtime", "state", "python-worker-isolation-attestation.json");
const processSandboxSourcePath = path.join(projectRoot, "apps", "agent", "src", "process-sandbox.mjs");
const workerSourcePath = path.join(projectRoot, "services", "chemistry-worker", "worker.py");
const defaultPythonExecutable = process.platform === "linux"
  ? "/usr/bin/python3"
  : "/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python";

export async function getPythonWorkerStatus() {
  const enabled = process.env.AUTO_R_ENABLE_PYTHON_WORKERS === "true";
  const pythonExecutable = process.env.AUTO_R_PYTHON_EXECUTABLE || defaultPythonExecutable;
  const isolation = await detectOsSandbox();
  let resolvedExecutable = null;
  let attestation = null;
  try {
    await access(pythonExecutable);
    resolvedExecutable = await realpath(pythonExecutable);
  } catch {}
  try {
    attestation = JSON.parse(await readFile(attestationPath, "utf8"));
  } catch {}
  const attestationValidation = resolvedExecutable
    ? validatePythonWorkerAttestation(attestation, {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        pythonRuntime: await pythonRuntimeIdentity(resolvedExecutable),
        processSandboxSourceHash: await fileSha256(processSandboxSourcePath),
        workerSourceHash: await fileSha256(workerSourcePath)
      })
    : { valid: false, reasons: ["PYTHON_RUNTIME_UNAVAILABLE"] };
  const isolationVerified = attestationValidation.valid;
  const ready = enabled && isolationVerified && isolation.available && Boolean(resolvedExecutable);
  return {
    enabled,
    ready,
    protocolVersion: "worker-protocol-v1",
    controlPlane: "node-harness",
    workerType: "chemistry-worker",
    workerVersion: "chemistry-worker-v1",
    operations: ["health", "reaction-input-audit"],
    pythonExecutableConfigured: Boolean(process.env.AUTO_R_PYTHON_EXECUTABLE),
    pythonExecutableAvailable: Boolean(resolvedExecutable),
    isolationAvailable: isolation.available,
    isolationVerified,
    attestationPath: "runtime/state/python-worker-isolation-attestation.json",
    attestationReasons: attestationValidation.reasons,
    verifiedAt: isolationVerified ? attestation.verifiedAt : null,
    verificationExpiresAt: isolationVerified ? attestation.expiresAt : null,
    isolation: isolation.type,
    transportConnected: true,
    invocationLedgerConnected: true,
    databaseWriteAuthority: false,
    networkAuthority: false,
    formalRecordAuthority: false,
    reason: ready
      ? "Python Worker is enabled and the OS-isolated ProcessSandbox transport is available."
      : enabled
        ? `Python Worker is enabled but isolation verification, the Python executable or OS ProcessSandbox is unavailable: ${attestationValidation.reasons.join(", ")}.`
      : "Python Worker execution is disabled by default."
  };
}
