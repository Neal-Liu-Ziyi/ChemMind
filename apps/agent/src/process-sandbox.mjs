import { access, realpath } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { ResourceSecurityError } from "./resource-security.mjs";

const MAX_TIMEOUT_MS = 15 * 60 * 1000;

function quoteSandboxPath(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export function pythonFrameworkHelper(runtimePath) {
  const match = String(runtimePath || "").match(/^\/Library\/Developer\/CommandLineTools\/Library\/Frameworks\/Python3[.]framework\/Versions\/([^/]+)\/bin\/python(?:3(?:[.]\d+)?)?$/);
  return match
    ? `/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/${match[1]}/Resources/Python.app/Contents/MacOS/Python`
    : null;
}

function sandboxProfile(root, scratch, outputs, runtimePath, runtimeType, runtimeReadOnlyPaths = [], runtimeExecutables = [runtimePath]) {
  const runtimeDirectory = path.dirname(runtimePath);
  const runtimeLibraryDirectory = path.resolve(runtimeDirectory, "../lib");
  const runtimeAncestors=[];
  for(let parent=runtimeDirectory;parent!==path.dirname(parent);parent=path.dirname(parent))runtimeAncestors.push(`(literal "${quoteSandboxPath(parent)}")`);
  const condaRoot=path.join(os.homedir(),'miniforge3','envs','autoresearch');
  const usesConda=runtimePath.startsWith(`${condaRoot}/`)||runtimeReadOnlyPaths.some(p=>p===condaRoot||p.startsWith(`${condaRoot}/`));
  const homeDeny=usesConda
    ? `(require-all (subpath "${quoteSandboxPath(os.homedir())}") (require-not (subpath "${quoteSandboxPath(condaRoot)}")) ${runtimeAncestors.map(p=>`(require-not ${p})`).join(' ')})`
    : `(subpath "${quoteSandboxPath(os.homedir())}")`;
  const pythonRuntimeReads = runtimeType === "python"
    ? '(subpath "/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework") (subpath "/Library/Python")'
    : "";
  const runtimeAssets = runtimeReadOnlyPaths.map((item) => `(subpath "${quoteSandboxPath(item)}")`).join(" ");
  return [
    "(version 1)",
    "(import \"system.sb\")",
    "(allow process-info*)",
    `(allow process-exec ${runtimeExecutables.map((item) => `(literal \"${quoteSandboxPath(item)}\")`).join(" ")})`,
    `(allow file-read* (literal \"${quoteSandboxPath(runtimePath)}\") (subpath \"${quoteSandboxPath(runtimeDirectory)}\") (subpath \"${quoteSandboxPath(runtimeLibraryDirectory)}\") ${pythonRuntimeReads} ${runtimeAssets} (subpath \"/opt/homebrew\") (subpath \"/usr/lib\") (subpath \"/System/Library\") (literal \"/dev/null\"))`,
    "(allow file-read* (literal \"/Library\") (literal \"/Library/Developer\") (literal \"/Library/Developer/CommandLineTools\") (literal \"/Library/Developer/CommandLineTools/Library\") (literal \"/Library/Developer/CommandLineTools/Library/Frameworks\") (literal \"/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework\") (literal \"/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions\") (literal \"/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9\") (literal \"/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/bin\"))",
    "(allow file-read-metadata (literal \"/\") (literal \"/Library\") (literal \"/Library/Developer\") (literal \"/Library/Developer/CommandLineTools\") (subpath \"/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework\"))",
    "(allow file-read* (literal \"/var\") (literal \"/private\") (literal \"/opt\") (literal \"/Users\"))",
    "(allow file-read-metadata (subpath \"/private/var\"))",
    `(allow file-read-metadata ${runtimeAncestors.join(' ')})`,
    `(allow file-read* (subpath \"${quoteSandboxPath(root)}\"))`,
    `(allow file-write* (subpath \"${quoteSandboxPath(scratch)}\") (subpath \"${quoteSandboxPath(outputs)}\"))`,
    `(deny file-read* (subpath \"${quoteSandboxPath(process.cwd())}\") ${homeDeny} (literal \"${quoteSandboxPath(path.join(process.cwd(), ".env"))}\") (literal \"${quoteSandboxPath(path.join(process.cwd(), "OpenAI_apikey.txt"))}\") (literal \"${quoteSandboxPath(path.join(process.cwd(), "apikey.txt"))}\") (subpath \"${quoteSandboxPath(path.join(process.cwd(), ".git"))}\"))`,
    "(deny network*)"
  ].join(" ");
}

async function commandExists(command) {
  try {
    await access(command);
    return true;
  } catch {
    return false;
  }
}

async function firstAvailableCommand(candidates) {
  for (const candidate of candidates) {
    if (await commandExists(candidate)) return candidate;
  }
  return null;
}

export async function detectOsSandbox() {
  if (process.platform === "darwin" && await commandExists("/usr/bin/sandbox-exec")) {
    return { available: true, type: "macos-sandbox-exec", command: "/usr/bin/sandbox-exec" };
  }
  if (process.platform === "linux") {
    const command = await firstAvailableCommand(["/usr/bin/bwrap", "/usr/bin/bubblewrap"]);
    return command
      ? { available: true, type: "linux-bubblewrap", command }
      : { available: false, type: "linux-bubblewrap-unavailable", command: null };
  }
  return { available: false, type: "unavailable", command: null };
}

export function buildLinuxBubblewrapArgs({ sandboxRoot, scratch, outputs, runtimePath, runtimeType, modulePath, args, env, runtimeReadOnlyPaths = [] }) {
  const condaRoot=path.join(os.homedir(),'miniforge3','envs','autoresearch');
  const allowedRuntimeRoot = ["/usr/bin", "/bin", "/opt/auto-r", condaRoot].find((root) => (
    runtimePath === root || runtimePath.startsWith(`${root}/`)
  ));
  if (!allowedRuntimeRoot) {
    throw new ResourceSecurityError(
      "Linux Sandbox runtime must be supplied by the isolated system or managed ChemMind runtime",
      "LINUX_RUNTIME_OUTSIDE_ISOLATED_ROOT"
    );
  }
  const relativeModule = path.relative(sandboxRoot, modulePath);
  if (!relativeModule || relativeModule.startsWith("..") || path.isAbsolute(relativeModule)) {
    throw new ResourceSecurityError("Linux Sandbox task module mapping is invalid", "PROCESS_MODULE_ESCAPE");
  }
  const isolatedModule = `/sandbox/${relativeModule.split(path.sep).join("/")}`;
  const isolatedRuntime = runtimePath;
  const managedRuntime = runtimePath === "/opt/auto-r" || runtimePath.startsWith("/opt/auto-r/");
  const runtimeBinDirectory = path.dirname(runtimePath);
  const optMountArgs = runtimeReadOnlyPaths.length || managedRuntime ? ["--ro-bind-try", "/opt", "/opt"] : [];
  const environmentArgs = Object.entries({...env,HOME:'/sandbox/scratch'})
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([key, value]) => ["--setenv", key, String(value)]);
  return [
    "--die-with-parent",
    "--new-session",
    "--unshare-all",
    "--unshare-net",
    "--clearenv",
    "--tmpfs", "/",
    "--proc", "/proc",
    "--dev", "/dev",
    "--dir", "/etc",
    "--dir", "/sandbox",
    "--ro-bind", "/usr", "/usr",
    ...optMountArgs,
    ...(allowedRuntimeRoot===condaRoot||runtimeReadOnlyPaths.some(p=>p===condaRoot||p.startsWith(`${condaRoot}/`))?["--ro-bind",condaRoot,condaRoot]:[]),
    "--tmpfs", runtimeBinDirectory,
    "--ro-bind", runtimePath, runtimePath,
    "--ro-bind-try", "/lib", "/lib",
    "--ro-bind-try", "/lib64", "/lib64",
    "--ro-bind-try", "/etc/ld.so.cache", "/etc/ld.so.cache",
    "--ro-bind", path.join(sandboxRoot, "inputs"), "/sandbox/inputs",
    "--bind", scratch, "/sandbox/scratch",
    "--bind", outputs, "/sandbox/outputs",
    "--chdir", "/sandbox/scratch",
    ...environmentArgs,
    isolatedRuntime,
    ...(runtimeType === "python" ? ["-I", "-B"] : []),
    isolatedModule,
    ...args
  ];
}

function validateTaskModule(sandbox, taskModule, runtimeType) {
  const root = path.resolve(sandbox.root);
  const modulePath = path.resolve(taskModule);
  if (!modulePath.startsWith(`${root}${path.sep}`)) {
    throw new ResourceSecurityError(
      "Process task module must be inside the Sandbox",
      "PROCESS_MODULE_ESCAPE"
    );
  }
  if (!(runtimeType === "python" ? /[.]py$/i : /[.]m?js$/i).test(modulePath)) {
    throw new ResourceSecurityError(
      `Process task module must match the ${runtimeType} runtime`,
      "PROCESS_MODULE_TYPE_FORBIDDEN"
    );
  }
  return modulePath;
}

export class ProcessSandboxProvider {
  constructor({ sandboxProvider, osSandbox = detectOsSandbox, clock = () => Date.now() }) {
    this.sandboxProvider = sandboxProvider;
    this.osSandbox = osSandbox;
    this.clock = clock;
  }

  async inspect() {
    return this.osSandbox();
  }

  async execute({ sandbox, taskModule, args = [], timeoutMs = 60_000, env = {}, signal = null, runtime = null, stdin = null, outputByteLimit = null }) {
    const isolation = await this.osSandbox();
    if (!isolation.available) {
      throw new ResourceSecurityError(
        "OS process isolation is unavailable; execution is blocked",
        "OS_ISOLATION_UNAVAILABLE",
        { isolation: isolation.type }
      );
    }
    const sandboxRoot = await realpath(sandbox.root);
    const projectRoot = path.resolve(process.cwd());
    const homeRoot = path.resolve(os.homedir());
    if (sandboxRoot === projectRoot || sandboxRoot.startsWith(`${projectRoot}${path.sep}`)
        || sandboxRoot === homeRoot || sandboxRoot.startsWith(`${homeRoot}${path.sep}`)) {
      throw new ResourceSecurityError(
        "OS Sandbox root must be outside the repository and user Home",
        "SANDBOX_ROOT_FORBIDDEN"
      );
    }
    const runtimeType = runtime?.type || "node";
    if (!["node", "python"].includes(runtimeType)) {
      throw new ResourceSecurityError("Process runtime is not supported", "PROCESS_RUNTIME_UNSUPPORTED");
    }
    const runtimeCandidate = runtimeType === "node" ? process.execPath : runtime?.executable;
    if (!runtimeCandidate || !path.isAbsolute(runtimeCandidate) || runtimeCandidate.includes("\0")) {
      throw new ResourceSecurityError("Process runtime executable is invalid", "PROCESS_RUNTIME_INVALID");
    }
    let runtimePath;
    try {
      runtimePath = await realpath(runtimeCandidate);
    } catch {
      throw new ResourceSecurityError("Process runtime executable is unavailable", "PROCESS_RUNTIME_UNAVAILABLE");
    }
    const runtimeExecutables = [runtimePath];
    const frameworkHelper = runtimeType === "python" && process.platform === "darwin"
      ? pythonFrameworkHelper(runtimePath)
      : null;
    if (frameworkHelper) {
      const resolvedHelper = await realpath(frameworkHelper).catch(() => null);
      if (!resolvedHelper || resolvedHelper !== frameworkHelper) {
        throw new ResourceSecurityError("Python Framework helper executable is unavailable", "PROCESS_RUNTIME_UNAVAILABLE");
      }
      runtimeExecutables.push(resolvedHelper);
    }
    const configuredReadPaths = Array.isArray(runtime?.readOnlyPaths) ? runtime.readOnlyPaths : [];
    if (configuredReadPaths.length > 8) throw new ResourceSecurityError("Process runtime has too many read-only asset paths", "PROCESS_RUNTIME_READ_PATH_INVALID");
    const runtimeReadOnlyPaths = [];
    for (const configuredPath of configuredReadPaths) {
      if (!path.isAbsolute(configuredPath) || configuredPath.includes("\0")) throw new ResourceSecurityError("Process runtime read-only asset path is invalid", "PROCESS_RUNTIME_READ_PATH_INVALID");
      const resolved = await realpath(configuredPath).catch(() => null);
      const condaRoot=path.join(homeRoot,'miniforge3','envs','autoresearch');
      const scopedConda=resolved&&(resolved===condaRoot||resolved.startsWith(`${condaRoot}/`));
      const allowed = resolved && (process.platform === "darwin"
        ? (scopedConda || resolved === "/Users/Shared/AutoR" || resolved.startsWith("/Users/Shared/AutoR/") || resolved === "/opt/homebrew" || resolved.startsWith("/opt/homebrew/"))
        : (scopedConda || resolved === "/opt/auto-r" || resolved.startsWith("/opt/auto-r/")));
      if (!allowed || resolved === projectRoot || resolved.startsWith(`${projectRoot}${path.sep}`) || resolved === homeRoot || (!scopedConda&&resolved.startsWith(`${homeRoot}${path.sep}`))) throw new ResourceSecurityError("Process runtime read-only asset path is outside approved roots", "PROCESS_RUNTIME_READ_PATH_FORBIDDEN");
      runtimeReadOnlyPaths.push(resolved);
    }
    const moduleCandidate = validateTaskModule(sandbox, taskModule, runtimeType);
    const modulePath = await realpath(moduleCandidate);
    if (modulePath !== sandboxRoot && !modulePath.startsWith(`${sandboxRoot}${path.sep}`)) {
      throw new ResourceSecurityError(
        "Resolved process task module escapes the Sandbox",
        "PROCESS_MODULE_ESCAPE"
      );
    }
    if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string" || arg.includes("\0"))) {
      throw new ResourceSecurityError("Process arguments are invalid", "PROCESS_ARGUMENT_INVALID");
    }
    const boundedTimeout = Number(timeoutMs);
    if (!Number.isInteger(boundedTimeout) || boundedTimeout < 1 || boundedTimeout > MAX_TIMEOUT_MS) {
      throw new ResourceSecurityError("Process timeout exceeds the security budget", "PROCESS_TIMEOUT_INVALID");
    }
    if (!env || typeof env !== "object" || Object.keys(env).some((key) => !/^AUTO_R_[A-Z0-9_]+$/.test(key))) {
      throw new ResourceSecurityError("Process environment contains a forbidden key", "PROCESS_ENV_FORBIDDEN");
    }
    const stdinBuffer = stdin == null ? Buffer.alloc(0) : Buffer.from(String(stdin), "utf8");
    if (stdinBuffer.length > sandbox.quota.maxFileBytes) {
      throw new ResourceSecurityError("Process stdin exceeded quota", "PROCESS_STDIN_QUOTA_EXCEEDED");
    }
    const boundedOutputBytes = outputByteLimit == null ? sandbox.quota.maxTotalBytes : Number(outputByteLimit);
    if (!Number.isInteger(boundedOutputBytes) || boundedOutputBytes < 1 || boundedOutputBytes > sandbox.quota.maxTotalBytes) {
      throw new ResourceSecurityError("Process output budget is invalid", "PROCESS_OUTPUT_BUDGET_INVALID");
    }
    const scratch = await realpath(path.join(sandboxRoot, "scratch"));
    const outputs = await realpath(path.join(sandboxRoot, "outputs"));
    const baseEnv = {
      AUTO_R_SANDBOX_ID: sandbox.sandboxId,
      AUTO_R_RUN_ID: sandbox.runId,
      AUTO_R_AGENT_ID: sandbox.agentId,
      AUTO_R_PROJECT_ID: sandbox.projectId,
      ...env
    };
    const command = isolation.command;
    const commandArgs = isolation.type === "macos-sandbox-exec"
      ? ["-p", sandboxProfile(sandboxRoot, scratch, outputs, runtimePath, runtimeType, runtimeReadOnlyPaths, runtimeExecutables), runtimePath,
          ...(runtimeType === "python" ? ["-I", "-B"] : []), modulePath, ...args]
      : isolation.type === "linux-bubblewrap"
        ? buildLinuxBubblewrapArgs({ sandboxRoot, scratch, outputs, runtimePath, runtimeType, modulePath, args, env: baseEnv, runtimeReadOnlyPaths })
        : (() => {
            throw new ResourceSecurityError("OS process isolation type is unsupported", "OS_ISOLATION_UNAVAILABLE");
          })();
    const startedAt = this.clock();
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason || new ResourceSecurityError("Sandbox process was cancelled", "PROCESS_CANCELLED"));
        return;
      }
      const child = spawn(command, commandArgs, {
        cwd: scratch,
        env: baseEnv,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true
      });
      child.stdin.on("error", () => {});
      const stdout = [];
      const stderr = [];
      let outputBytes = 0;
      let timedOut = false;
      let cancelled = false;
      const abort = () => {
        cancelled = true;
        child.kill("SIGKILL");
      };
      signal?.addEventListener("abort", abort, { once: true });
      const collect = (target) => (chunk) => {
        outputBytes += chunk.length;
        if (outputBytes > boundedOutputBytes) {
          child.kill("SIGKILL");
          return;
        }
        target.push(chunk);
      };
      child.stdout.on("data", collect(stdout));
      child.stderr.on("data", collect(stderr));
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, boundedTimeout);
      child.once("error", (error) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        reject(new ResourceSecurityError(`Sandbox process could not start: ${error.message}`, "PROCESS_START_FAILED"));
      });
      child.once("close", (code, terminationSignal) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        const result = {
          isolation: isolation.type,
          exitCode: code,
          signal: terminationSignal,
          timedOut,
          durationMs: this.clock() - startedAt,
          stdout: Buffer.concat(stdout).toString("utf8"),
          stderr: Buffer.concat(stderr).toString("utf8")
        };
        if (outputBytes > boundedOutputBytes) {
          reject(new ResourceSecurityError("Sandbox process output exceeded quota", "PROCESS_OUTPUT_QUOTA_EXCEEDED", result));
        } else if (cancelled) {
          reject(new ResourceSecurityError("Sandbox process was cancelled", "PROCESS_CANCELLED", result));
        } else if (timedOut) {
          reject(new ResourceSecurityError("Sandbox process timed out", "PROCESS_TIMEOUT", result));
        } else if (code !== 0) {
          reject(new ResourceSecurityError("Sandbox process failed", "PROCESS_FAILED", result));
        } else {
          resolve(result);
        }
      });
      child.stdin.end(stdinBuffer);
    });
  }
}
