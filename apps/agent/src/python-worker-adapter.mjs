import crypto from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateWorkerResult, validateWorkerTaskEnvelope } from "@auto-r/contracts/worker";
import { scanForSensitiveData } from "./tool-proxy.mjs";

const DEFAULT_WORKER_SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../services/chemistry-worker/worker.py"
);
const DEFAULT_PYTHON_EXECUTABLE = process.platform === "linux"
  ? "/usr/bin/python3"
  : "/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python";

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

export class WorkerAdapterError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = "WorkerAdapterError";
    this.code = code;
    this.details = details;
  }
}

export class DisabledPythonWorkerAdapter {
  status() {
    return { enabled: false, protocolVersion: "worker-protocol-v1", isolation: "disabled" };
  }

  async execute() {
    throw new WorkerAdapterError("Python Worker execution is disabled", "PYTHON_WORKER_DISABLED");
  }
}

export class StdioPythonWorkerTransport {
  constructor({
    pythonExecutable = process.env.AUTO_R_PYTHON_EXECUTABLE || DEFAULT_PYTHON_EXECUTABLE,
    workerScript = DEFAULT_WORKER_SCRIPT,
    allowHostExecution = false,
    spawnImplementation = spawn
  } = {}) {
    this.pythonExecutable = path.resolve(pythonExecutable);
    this.workerScript = path.resolve(workerScript);
    this.allowHostExecution = allowHostExecution === true;
    this.spawnImplementation = spawnImplementation;
  }

  async execute(task) {
    if (!this.allowHostExecution) {
      throw new WorkerAdapterError(
        "Python Worker requires an isolated ProcessSandbox transport",
        "PYTHON_WORKER_ISOLATION_REQUIRED"
      );
    }
    const input = `${JSON.stringify(task)}\n`;
    return new Promise((resolve, reject) => {
      const child = this.spawnImplementation(
        this.pythonExecutable,
        ["-I", "-B", this.workerScript],
        {
          cwd: path.dirname(this.workerScript),
          env: { PYTHONIOENCODING: "utf-8", PYTHONDONTWRITEBYTECODE: "1" },
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true
        }
      );
      const stdout = [];
      const stderr = [];
      let outputBytes = 0;
      let exceeded = false;
      let timedOut = false;
      const collect = (target) => (chunk) => {
        outputBytes += chunk.length;
        if (outputBytes > task.budget.maxOutputBytes) {
          exceeded = true;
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
      }, task.budget.maxDurationMs);
      child.once("error", (error) => {
        clearTimeout(timer);
        reject(new WorkerAdapterError(`Python Worker could not start: ${error.message}`, "PYTHON_WORKER_START_FAILED"));
      });
      child.once("close", (code, signal) => {
        clearTimeout(timer);
        const details = {
          exitCode: code,
          signal,
          stderr: Buffer.concat(stderr).toString("utf8").slice(0, 4000)
        };
        if (exceeded) reject(new WorkerAdapterError("Python Worker output exceeded budget", "PYTHON_WORKER_OUTPUT_BUDGET_EXCEEDED", details));
        else if (timedOut) reject(new WorkerAdapterError("Python Worker timed out", "PYTHON_WORKER_TIMEOUT", details));
        else if (code !== 0) reject(new WorkerAdapterError("Python Worker failed", "PYTHON_WORKER_FAILED", details));
        else resolve(Buffer.concat(stdout).toString("utf8"));
      });
      child.stdin.end(input);
    });
  }
}

export class ProcessSandboxPythonWorkerTransport {
  constructor({ processSandboxProvider, sandbox, workerModule, pythonExecutable, signal = null }) {
    this.processSandboxProvider = processSandboxProvider;
    this.sandbox = sandbox;
    this.workerModule = workerModule;
    this.pythonExecutable = pythonExecutable;
    this.signal = signal;
  }

  async execute(task) {
    if (!this.processSandboxProvider?.execute || !this.sandbox || !this.workerModule) {
      throw new WorkerAdapterError("Python ProcessSandbox transport is incomplete", "PYTHON_WORKER_TRANSPORT_UNAVAILABLE");
    }
    const result = await this.processSandboxProvider.execute({
      sandbox: this.sandbox,
      taskModule: this.workerModule,
      runtime: { type: "python", executable: this.pythonExecutable },
      stdin: `${JSON.stringify(task)}\n`,
      timeoutMs: task.budget.maxDurationMs,
      outputByteLimit: task.budget.maxOutputBytes,
      env: { AUTO_R_WORKER_PROTOCOL: task.protocolVersion },
      signal: this.signal
    });
    return result.stdout;
  }
}

export class PythonWorkerAdapter {
  constructor({ enabled = false, transport } = {}) {
    this.enabled = enabled === true;
    this.transport = transport;
  }

  status() {
    return {
      enabled: this.enabled,
      protocolVersion: "worker-protocol-v1",
      isolation: this.transport instanceof ProcessSandboxPythonWorkerTransport
        ? "process-sandbox"
        : this.transport instanceof StdioPythonWorkerTransport && !this.transport.allowHostExecution
          ? "required"
          : "transport-managed"
    };
  }

  async execute(input) {
    if (!this.enabled) throw new WorkerAdapterError("Python Worker execution is disabled", "PYTHON_WORKER_DISABLED");
    if (!this.transport?.execute) throw new WorkerAdapterError("Python Worker transport is unavailable", "PYTHON_WORKER_TRANSPORT_UNAVAILABLE");
    const task = validateWorkerTaskEnvelope(input);
    const inputScan = scanForSensitiveData(task);
    if (!inputScan.safe) throw new WorkerAdapterError("Worker Task contains secret-like data", "PYTHON_WORKER_SECRET_BLOCKED", { findings: inputScan.findings });
    const raw = await this.transport.execute(task);
    let parsed;
    try {
      parsed = JSON.parse(String(raw).trim());
    } catch {
      throw new WorkerAdapterError("Python Worker returned invalid JSON", "PYTHON_WORKER_INVALID_JSON");
    }
    const result = validateWorkerResult(parsed, {
      requestId: task.requestId,
      workerType: task.workerType,
      outputSchema: task.outputSchema
    });
    const outputScan = scanForSensitiveData(result);
    if (!outputScan.safe) throw new WorkerAdapterError("Python Worker returned secret-like data", "PYTHON_WORKER_SECRET_BLOCKED", { findings: outputScan.findings });
    return {
      ...result,
      requestHash: hash(task),
      responseHash: hash(result),
      executionAuthority: "none",
      databaseWriteAuthority: false,
      networkAuthority: false
    };
  }
}
