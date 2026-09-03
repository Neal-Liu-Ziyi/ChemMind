import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ProcessSandboxPythonWorkerTransport,
  PythonWorkerAdapter
} from "@auto-r/agent";
import { evaluateContextManifestContract } from "@auto-r/agent";
import { validateWorkerTaskEnvelope } from "@auto-r/contracts/worker";
import {
  assertWorkerInvocationAvailable,
  recordWorkerInvocation,
  verifyWorkerTaskBinding
} from "../repositories/agent-worker-repository.mjs";
import {
  destroySandboxRecord,
  registerSandbox
} from "../repositories/agent-security-repository.mjs";
import { getPythonWorkerStatus } from "./python-worker-service.mjs";
import { getContextContractEvaluation, getContextManifest } from "../repositories/agent-context-repository.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const workerSourcePath = path.join(projectRoot, "services", "chemistry-worker", "worker.py");
const sandboxRoot = path.join(os.tmpdir(), "auto-r-python-worker-sandboxes");
const defaultPythonExecutable = process.platform === "linux"
  ? "/usr/bin/python3"
  : "/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python";

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function invocationStatus(error) {
  if (error?.code === "PROCESS_CANCELLED") return "cancelled";
  if (error?.code === "PROCESS_TIMEOUT") return "timed-out";
  return "failed";
}

export async function executeIsolatedPythonWorkerTask(input, {
  idempotencyKey,
  signal = null,
  pythonExecutable = process.env.AUTO_R_PYTHON_EXECUTABLE || defaultPythonExecutable,
  localSandboxProvider = new LocalSandboxProvider({ rootDir: sandboxRoot }),
  processSandboxProvider = null,
  attestationVerifier = getPythonWorkerStatus,
  contextLoader = getContextManifest,
  contextEvaluationLoader = getContextContractEvaluation,
  contextEvaluator = evaluateContextManifestContract
} = {}) {
  if (process.env.AUTO_R_ENABLE_PYTHON_WORKERS !== "true") {
    const error = new Error("Python Worker execution is disabled");
    error.code = "PYTHON_WORKER_DISABLED";
    throw error;
  }
  const workerStatus = await attestationVerifier();
  if (!workerStatus?.ready) {
    const error = new Error("Python Worker isolation has not been verified for this host and source version");
    error.code = "PYTHON_WORKER_ISOLATION_UNVERIFIED";
    error.details = { reasons: workerStatus?.attestationReasons || ["ATTESTATION_MISSING"] };
    throw error;
  }
  const task = validateWorkerTaskEnvelope(input);
  if (!idempotencyKey || String(idempotencyKey).length > 240) throw new Error("Worker idempotencyKey is required and must be 240 characters or fewer");
  if (task.workerType !== "chemistry-worker" || !["health", "reaction-input-audit"].includes(task.operation)) {
    const error = new Error("Worker type or operation is not enabled");
    error.code = "PYTHON_WORKER_OPERATION_DISABLED";
    throw error;
  }
  let contextEvaluation = null;
  if (task.operation !== "health") {
    if (!task.contextManifestId) {
      const error = new Error("Worker Task requires a verified Context Manifest"); error.code = "WORKER_CONTEXT_REQUIRED"; throw error;
    }
    const manifest = await contextLoader(task.contextManifestId);
    contextEvaluation = await contextEvaluationLoader(task.contextManifestId);
    const preflight = contextEvaluator({ manifest, expected: { runId: task.runId, stepId: task.stepId, agentId: task.agentId, agentRole: task.roleId, executionKind: "worker", requireHandoff: true } });
    if (contextEvaluation.status !== "passed" || contextEvaluation.contextHash !== manifest.contextHash || preflight.status !== "passed" || manifest.executionKind !== "worker") {
      const error = new Error("Worker Context failed the persisted Context Contract"); error.code = "WORKER_CONTEXT_CONTRACT_INVALID"; error.details = { findings: preflight.findings }; throw error;
    }
  }
  await verifyWorkerTaskBinding(task);
  await assertWorkerInvocationAvailable({ runId: task.runId, workerType: task.workerType, operation: task.operation, idempotencyKey });

  const processProvider = processSandboxProvider || new ProcessSandboxProvider({ sandboxProvider: localSandboxProvider });
  const isolation = await processProvider.inspect();
  if (!isolation.available) {
    const error = new Error("Python Worker OS isolation is unavailable");
    error.code = "OS_ISOLATION_UNAVAILABLE";
    error.details = { isolation: isolation.type };
    throw error;
  }

  const executionAgentId = `PYW-${crypto.createHash("sha256").update(`${task.agentId}:${task.requestId}`).digest("hex").slice(0, 20)}`;
  const sandbox = await localSandboxProvider.provision({
    runId: task.runId,
    agentId: executionAgentId,
    projectId: task.projectId,
    roleId: task.roleId,
    inputRefs: task.inputRefs,
    quota: {
      maxFileBytes: Math.max(300_000, task.budget.maxOutputBytes),
      maxTotalBytes: Math.max(1_000_000, task.budget.maxOutputBytes),
      maxFiles: 10
    }
  });
  let registered = false;
  const startedAt = Date.now();
  const requestHash = hash(task);
  try {
    const workerSource = await readFile(workerSourcePath, "utf8");
    await localSandboxProvider.writeTaskModule(sandbox, "worker.py", workerSource);
    await registerSandbox({
      sandboxId: sandbox.sandboxId,
      runId: task.runId,
      projectId: task.projectId,
      agentId: task.agentId,
      roleId: task.roleId,
      providerType: "process-python",
      rootRef: `${task.runId}/${executionAgentId}`,
      resourcePolicy: {
        filesystem: "sandbox-only",
        network: "deny",
        hostAccess: false,
        runtime: "python",
        protocolVersion: task.protocolVersion,
        logicalAgentId: task.agentId,
        quota: sandbox.quota,
        isolation: isolation.type
      }
    });
    registered = true;
    const transport = new ProcessSandboxPythonWorkerTransport({
      processSandboxProvider: processProvider,
      sandbox,
      workerModule: path.join(sandbox.root, "scratch", "worker.py"),
      pythonExecutable,
      signal
    });
    const result = await new PythonWorkerAdapter({ enabled: true, transport }).execute(task);
    const invocation = await recordWorkerInvocation({
      ...task,
      idempotencyKey,
      workerVersion: result.workerVersion,
      status: result.status,
      requestHash: result.requestHash,
      responseHash: result.responseHash,
      isolationType: isolation.type,
      durationMs: Date.now() - startedAt,
      artifactCount: result.artifacts.length,
      observationCount: result.observations.length,
      uncertaintyCount: result.uncertainties.length,
      contextManifestId: task.contextManifestId,
      contextEvaluationId: contextEvaluation?.id || null
    });
    return { result, invocation };
  } catch (error) {
    await recordWorkerInvocation({
      ...task,
      idempotencyKey,
      status: invocationStatus(error),
      requestHash,
      responseHash: null,
      isolationType: isolation.type,
      durationMs: Date.now() - startedAt,
      errorCode: error.code || "PYTHON_WORKER_FAILED",
      contextManifestId: task.contextManifestId,
      contextEvaluationId: contextEvaluation?.id || null
    }).catch(() => {});
    throw error;
  } finally {
    await localSandboxProvider.destroy(sandbox).catch(() => {});
    if (registered) await destroySandboxRecord(sandbox.sandboxId, "python-worker-execution-complete").catch(() => {});
  }
}
