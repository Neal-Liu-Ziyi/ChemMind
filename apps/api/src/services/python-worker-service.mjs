export async function getPythonWorkerStatus() {
  const enabled = process.env.AUTO_R_ENABLE_PYTHON_WORKERS === "true";
  return {
    enabled,
    ready: false,
    protocolVersion: "worker-protocol-v1",
    controlPlane: "node-harness",
    workerType: "chemistry-worker",
    workerVersion: "chemistry-worker-v1",
    operations: ["health", "reaction-input-audit"],
    pythonExecutableConfigured: Boolean(process.env.AUTO_R_PYTHON_EXECUTABLE),
    isolation: "process-sandbox-transport-required",
    databaseWriteAuthority: false,
    networkAuthority: false,
    formalRecordAuthority: false,
    reason: enabled
      ? "Python Worker is configured but remains blocked until an isolated ProcessSandbox transport is connected."
      : "Python Worker execution is disabled by default."
  };
}
