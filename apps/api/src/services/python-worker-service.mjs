import { access, realpath } from "node:fs/promises";
import { detectOsSandbox } from "@auto-r/agent";

export async function getPythonWorkerStatus() {
  const enabled = process.env.AUTO_R_ENABLE_PYTHON_WORKERS === "true";
  const isolationVerified = process.env.AUTO_R_PYTHON_WORKER_ISOLATION_VERIFIED === "true";
  const pythonExecutable = process.env.AUTO_R_PYTHON_EXECUTABLE || "/usr/bin/python3";
  const isolation = await detectOsSandbox();
  let resolvedExecutable = null;
  try {
    await access(pythonExecutable);
    resolvedExecutable = await realpath(pythonExecutable);
  } catch {}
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
    isolation: isolation.type,
    transportConnected: true,
    invocationLedgerConnected: true,
    databaseWriteAuthority: false,
    networkAuthority: false,
    formalRecordAuthority: false,
    reason: ready
      ? "Python Worker is enabled and the OS-isolated ProcessSandbox transport is available."
      : enabled
        ? "Python Worker is enabled but isolation verification, the Python executable or OS ProcessSandbox is unavailable."
      : "Python Worker execution is disabled by default."
  };
}
