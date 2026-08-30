import { query } from "../repositories/database.mjs";
import {
  validatePlaybookCandidateInput,
  validatePlaybookFeedbackInput,
  validateProgramExperienceCandidateInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgentPlaybookItemEvent,
  createAgentPlaybookItem,
  getAgentPlaybookItem,
  listAgentPlaybookItems
} from "../repositories/agent-playbook-repository.mjs";
import { activateEvaluatedProgramExperience, getProgramExperienceEvaluationAudit, programExperienceHash } from "./program-experience-evaluation-service.mjs";

async function assertProgram(programId) {
  const result = await query("SELECT id FROM research_programs WHERE id = $1 AND status = 'active'", [programId]);
  if (!result.rowCount) throw new Error("Research program not found");
}

export async function createPlaybookCandidate(payload, dependencies = {}) {
  const input = (dependencies.validateCandidate || validatePlaybookCandidateInput)(payload);
  if (input.scopeType === "run") {
    const run = await (dependencies.getRun || getAgentRun)(input.runId || input.scopeId);
    if (run.run.id !== input.scopeId || (input.programId && input.programId !== run.run.programId) || (input.projectId && input.projectId !== run.run.projectId)) throw new Error("Playbook Candidate scope does not match the Run");
  }
  if (input.scopeType === "program") await assertProgram(input.programId || input.scopeId);
  return (dependencies.createItem || createAgentPlaybookItem)({
    ...input,
    createdBy: input.scopeType === "program" ? "program-curator" : "reflector"
  });
}

export async function createProgramExperienceCandidate(payload, dependencies = {}) {
  const input = (dependencies.validateExperience || validateProgramExperienceCandidateInput)(payload);
  await (dependencies.assertProgram || assertProgram)(input.programId);
  if (input.privacyClass === "private" || input.privacyClass === "project") {
    const error = new Error("Program Experience must be de-identified or shareable at Program scope");
    error.code = "PROGRAM_EXPERIENCE_PRIVACY_BLOCKED";
    throw error;
  }
  return (dependencies.createItem || createAgentPlaybookItem)({
    scopeType: "program",
    scopeId: input.programId,
    programId: input.programId,
    category: input.category,
    content: input.content,
    applicability: input.applicability,
    nonApplicability: input.nonApplicability,
    counterexamples: input.counterexamples,
    sourceProjectIds: input.sourceProjectIds,
    sourceRunIds: input.sourceRunIds,
    sourceEventIds: input.sourceEventIds,
    sourceArtifactIds: input.sourceArtifactIds,
    sourceSpanIds: input.sourceSpanIds,
    supportingRecordIds: input.supportingRecordIds,
    privacyClass: input.privacyClass,
    confidence: input.confidence,
    evaluationVersion: input.evaluationVersion || null,
    trustLevel: "candidate",
    status: "candidate",
    researcherConfirmed: true,
    createdBy: "program-curator",
    idempotencyKey: input.idempotencyKey
  });
}

export async function activateProgramExperience(itemId, payload = {}, dependencies = {}) {
  if (!Object.keys(dependencies).length) return activateEvaluatedProgramExperience(itemId, payload);
  const item = await (dependencies.getItem || getAgentPlaybookItem)(itemId);
  if (item.scopeType !== "program" || item.status !== "candidate") throw new Error("Only a Program-scope Candidate can be activated");
  if (item.privacyClass === "private" || item.privacyClass === "project") {
    const error = new Error("Program Experience privacy review is incomplete");
    error.code = "PROGRAM_EXPERIENCE_PRIVACY_BLOCKED";
    throw error;
  }
  const reason = String(payload.reason || "").trim();
  if (!reason) throw new Error("Program Experience activation reason is required");
  if (payload.researcherConfirmed !== true) {
    const error = new Error("Researcher confirmation is required to activate Program Experience");
    error.code = "PROGRAM_EXPERIENCE_RESEARCHER_CONFIRMATION_REQUIRED";
    throw error;
  }
  return (dependencies.appendEvent || appendAgentPlaybookItemEvent)({
    itemId,
    eventType: "activated",
    payload: { privacyReview: "passed", generalizationReview: "passed" },
    reason,
    researcherConfirmed: payload.researcherConfirmed === true,
    createdBy: "researcher",
    idempotencyKey: payload.idempotencyKey
  });
}

export async function recordPlaybookFeedback(itemId, payload, dependencies = {}) {
  const input = (dependencies.validateFeedback || validatePlaybookFeedbackInput)(payload);
  return (dependencies.appendEvent || appendAgentPlaybookItemEvent)({
    itemId,
    eventType: input.eventType,
    payload: input.payload,
    reason: input.reason,
    researcherConfirmed: input.researcherConfirmed,
    createdBy: "researcher",
    idempotencyKey: input.idempotencyKey
  });
}

export async function listProgramExperience(programId) {
  await assertProgram(programId);
  const [items,evaluation]=await Promise.all([listAgentPlaybookItems({ scopeType: "program", scopeId: programId }),getProgramExperienceEvaluationAudit(programId)]);
  return { items:items.map(item=>({...item,itemHash:programExperienceHash(item)})),evaluation };
}
