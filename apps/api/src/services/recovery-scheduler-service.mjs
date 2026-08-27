import crypto from "node:crypto";
import {
  validateDeadLetterRequeueInput,
  validateRecoveryJobCancellationInput
} from "@auto-r/contracts/agent";
import {
  cancelRecoveryJob,
  completeRecoveryJob,
  deferRecoveryJob,
  failRecoveryJob,
  heartbeatRecoveryJob,
  leaseDueRecoveryJob,
  listRecoveryJobs,
  requeueDeadLetterJob,
  startRecoveryJob
} from "../repositories/recovery-job-repository.mjs";
import { retrieveLiteratureForAgentRun } from "./agent-execution-service.mjs";
import { getAgentProviderHealthStatus } from "./model-adapter-service.mjs";

export function recoverySchedulerEnabled() {
  return String(process.env.AUTO_R_ENABLE_RECOVERY_SCHEDULER || "").toLowerCase() === "true";
}

function timeoutError() {
  const error = new Error("Recovery Job execution timed out");
  error.code = "RECOVERY_JOB_TIMEOUT";
  return error;
}

async function defaultExecutor(job, { signal } = {}) {
  return retrieveLiteratureForAgentRun(job.runId, job.payload, {
    signal,
    recoveryJob: {
      jobId: job.id,
      leaseToken: job.leaseToken,
      workerId: job.leaseOwner
    }
  });
}

export async function runRecoverySchedulerTick({
  workerId = `recovery-worker-${crypto.randomUUID()}`,
  now = new Date(),
  leaseSeconds = Number(process.env.AUTO_R_RECOVERY_LEASE_SECONDS || 300),
  timeoutMs = Number(process.env.AUTO_R_RECOVERY_TIMEOUT_MS || 180_000),
  executor = defaultExecutor,
  circuitStatusLoader = getAgentProviderHealthStatus
} = {}) {
  const operationNow = () => new Date(Math.max(Date.now(), new Date(now).getTime()));
  let job = await leaseDueRecoveryJob({ workerId, leaseSeconds, now });
  if (!job) return { status: "idle", workerId, job: null };
  const circuit = await circuitStatusLoader();
  const state = circuit.states?.[0];
  if (state?.state === "open" && state.nextProbeAt && new Date(state.nextProbeAt) > new Date(now)) {
    const deferred = await deferRecoveryJob(job, new Date(state.nextProbeAt), "PROVIDER_CIRCUIT_OPEN", { retryAt: state.nextProbeAt }, now);
    return { status: "deferred", workerId, job: deferred };
  }
  job = await startRecoveryJob(job, now);
  const controller = new AbortController();
  let heartbeatBusy = false;
  const heartbeat = setInterval(async () => {
    if (heartbeatBusy) return;
    heartbeatBusy = true;
    try {
      job = await heartbeatRecoveryJob(job, leaseSeconds);
    } catch (error) {
      controller.abort(error);
    } finally {
      heartbeatBusy = false;
    }
  }, Math.max(1000, Math.min(5000, Math.floor(leaseSeconds * 1000 / 3))));
  let timeoutHandle;
  try {
    const result = await Promise.race([
      executor(job, { signal: controller.signal }),
      new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          const error = timeoutError();
          controller.abort(error);
          reject(error);
        }, timeoutMs);
      })
    ]);
    if (!["waiting-for-researcher", "completed"].includes(result?.run?.status)) {
      const error = new Error(`Recovery execution ended in ${result?.run?.status || "unknown"}`);
      error.code = "RECOVERY_EXECUTION_NOT_VERIFIED";
      throw error;
    }
    const completed = await completeRecoveryJob(job, { runStatus: result.run.status, stateVersion: result.run.stateVersion }, operationNow());
    return { status: "completed", workerId, job: completed, run: result.run };
  } catch (error) {
    const failed = await failRecoveryJob(job, error, { retryable: false }, operationNow());
    return { status: failed.status, workerId, job: failed, error: { code: error.code || "RECOVERY_JOB_FAILED", message: error.message } };
  } finally {
    clearInterval(heartbeat);
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

export async function getRecoverySchedulerStatus(projectId = null) {
  const ledger = await listRecoveryJobs({ projectId });
  return {
    enabled: recoverySchedulerEnabled(),
    pollIntervalMs: Number(process.env.AUTO_R_RECOVERY_POLL_MS || 2000),
    leaseSeconds: Number(process.env.AUTO_R_RECOVERY_LEASE_SECONDS || 300),
    timeoutMs: Number(process.env.AUTO_R_RECOVERY_TIMEOUT_MS || 180_000),
    ...ledger
  };
}

export async function cancelRecoverySchedulerJob(projectId, jobId, payload) {
  const input = validateRecoveryJobCancellationInput(payload);
  await cancelRecoveryJob(projectId, jobId, input.reason);
  return getRecoverySchedulerStatus(projectId);
}

export async function requeueRecoverySchedulerJob(projectId, jobId, payload) {
  const input = validateDeadLetterRequeueInput(payload);
  await requeueDeadLetterJob({ projectId, jobId, ...input });
  return getRecoverySchedulerStatus(projectId);
}

export function startRecoverySchedulerLoop() {
  if (!recoverySchedulerEnabled()) return () => {};
  const workerId = `recovery-worker-${process.pid}`;
  const pollIntervalMs = Number(process.env.AUTO_R_RECOVERY_POLL_MS || 2000);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await runRecoverySchedulerTick({ workerId });
    } catch (error) {
      console.error(`Recovery Scheduler tick failed safely: ${error.message}`);
    } finally {
      busy = false;
    }
  }, pollIntervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
