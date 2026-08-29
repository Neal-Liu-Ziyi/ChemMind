import crypto from "node:crypto";
import { planAgenticRetrieval } from "@auto-r/agent";
import { AgentContractValidationError, validateAgenticRetrievalPlanInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { createAgenticRetrievalPlan } from "../repositories/agentic-retrieval-repository.mjs";

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

export async function createRunAgenticRetrievalPlan(runId, payload, dependencies = {}) {
  const getRun = dependencies.getRun || getAgentRun;
  const createPlan = dependencies.createPlan || createAgenticRetrievalPlan;
  const detail = await getRun(runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Agentic Retrieval Plan requires a researcher-approved planned Run");
    error.code = "AGENTIC_RETRIEVAL_RUN_NOT_READY";
    throw error;
  }
  const input = validateAgenticRetrievalPlanInput(payload);
  const plan = planAgenticRetrieval(input);
  return createPlan({
    runId,
    runStateVersion: detail.run.stateVersion,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId: input.agentId,
    roleId: input.roleId,
    queryHash: hash(input.queryText.trim()),
    researchMode: input.researchMode,
    intent: plan.intent,
    plan,
    planHash: plan.planHash,
    idempotencyKey: input.idempotencyKey,
    createdBy: input.agentId
  });
}
