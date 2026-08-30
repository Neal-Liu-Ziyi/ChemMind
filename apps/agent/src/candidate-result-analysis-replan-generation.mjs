import crypto from "node:crypto";
import { buildCanonicalCriticalResultAnalysisContent, bindCriticalResultAnalysisInputs } from "./candidate-result-analysis-critical-generation.mjs";
import { verifyResultAnalysis } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION = "candidate-replan-result-analysis-generator-v1";
export const CANDIDATE_RESULT_ANALYSIS_REPLAN_VERIFIER_VERSION = "candidate-replan-result-analysis-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const OUTPUT_FIELDS = ["analysisVersion", "runId", "proposalCandidateId", "proposalHash", "experimentResultId", "observedOutcome", "observedValue", "expectedValue", "tolerance", "deviation", "classification", "hypothesisImpact", "nextAction", "sourceRecordIds", "limitations", "status", "formalRecordWritten", "analysisHash", "authoritativeInputBinding", "sourceCandidateContentUsed"];

export function buildResultAnalysisReplanReplacement({ action, candidate, replanReturn, run, brief, analysisInputs }) {
  if (!action?.id || action.route !== "replan" || action.status !== "waiting-for-adapter" || candidate?.artifactType !== "result-analysis" || candidate?.currentVersion?.id !== action.candidateVersionId || replanReturn?.actionId !== action.id || replanReturn?.findingId !== action.findingId || replanReturn?.decision?.decision !== "approved" || replanReturn?.plan?.artifactType !== "result-analysis" || replanReturn?.runId !== run?.id || replanReturn?.researchBriefId !== brief?.id || Number(replanReturn?.researchBriefVersion) !== Number(brief?.version)) throw new Error("Result Analysis Replan replacement binding is invalid");
  bindCriticalResultAnalysisInputs({ run, ...analysisInputs });
  const content = buildCanonicalCriticalResultAnalysisContent({ run, ...analysisInputs });
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Result Analysis Replan replacement produced no Candidate diff");
  const descriptor = {
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    parentCandidateVersionId: candidate.currentVersion.id,
    parentContentHash: candidate.currentVersion.contentHash,
    findingId: action.findingId,
    replanReturnId: replanReturn.id,
    replanReturnHash: replanReturn.returnHash,
    replanDecisionId: replanReturn.decision.id,
    replanDecisionHash: replanReturn.decision.decisionHash,
    planHash: replanReturn.planHash,
    runId: run.id,
    researchBriefId: brief.id,
    researchBriefVersion: Number(brief.version),
    proposalCandidateId: analysisInputs.proposalCandidate.id,
    proposalCandidateVersionId: analysisInputs.proposalCandidate.currentVersion.id,
    proposalContentHash: analysisInputs.proposalCandidate.currentVersion.contentHash,
    proposalApprovalId: analysisInputs.proposalApproval.id,
    proposalExperimentLinkHash: hash(analysisInputs.proposalExperimentLink),
    experimentResultId: analysisInputs.experimentResult.id,
    experimentResultHash: hash(analysisInputs.experimentResult),
    reactionRecordHash: hash(analysisInputs.reactionRecord),
    sourceRecordIds: content.sourceRecordIds,
    contentHash: hash(content),
    changedFields,
    replanScientificContentUsed: false,
    sourceCandidateContentUsed: false,
    formalResultModified: false,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...descriptor, content, sourceSpanIds: [], generationHash: hash(descriptor) };
}

export function verifyResultAnalysisReplanReplacement({ action, candidate, replanReturn, run, brief, analysisInputs, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "sourceSpanIds", "generationHash"].includes(key))))) findings.push({ code: "RESULT_ANALYSIS_REPLAN_HASH_INVALID" });
  const expectedBinding = {
    actionId: action?.id,
    candidateId: candidate?.id,
    parentCandidateVersionId: candidate?.currentVersion?.id,
    parentContentHash: candidate?.currentVersion?.contentHash,
    findingId: action?.findingId,
    replanReturnId: replanReturn?.id,
    replanReturnHash: replanReturn?.returnHash,
    replanDecisionId: replanReturn?.decision?.id,
    replanDecisionHash: replanReturn?.decision?.decisionHash,
    planHash: replanReturn?.planHash,
    runId: run?.id,
    researchBriefId: brief?.id,
    researchBriefVersion: Number(brief?.version),
    proposalCandidateId: analysisInputs?.proposalCandidate?.id,
    proposalCandidateVersionId: analysisInputs?.proposalCandidate?.currentVersion?.id,
    proposalContentHash: analysisInputs?.proposalCandidate?.currentVersion?.contentHash,
    proposalApprovalId: analysisInputs?.proposalApproval?.id,
    proposalExperimentLinkHash: hash(analysisInputs?.proposalExperimentLink),
    experimentResultId: analysisInputs?.experimentResult?.id,
    experimentResultHash: hash(analysisInputs?.experimentResult),
    reactionRecordHash: hash(analysisInputs?.reactionRecord)
  };
  if (Object.entries(expectedBinding).some(([key, value]) => generation?.[key] !== value)) findings.push({ code: "RESULT_ANALYSIS_REPLAN_BINDING_INVALID" });
  let expectedContent = null;
  try {
    bindCriticalResultAnalysisInputs({ run, ...(analysisInputs || {}) });
    expectedContent = buildCanonicalCriticalResultAnalysisContent({ run, ...(analysisInputs || {}) });
  } catch {
    findings.push({ code: "RESULT_ANALYSIS_REPLAN_AUTHORITATIVE_INPUT_INVALID" });
  }
  const expectedChangedFields = expectedContent ? OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field])) : [];
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.sourceRecordIds || []) !== hash(expectedContent?.sourceRecordIds || []) || (generation?.sourceSpanIds || []).length || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.replanScientificContentUsed !== false || generation?.sourceCandidateContentUsed !== false || generation?.formalResultModified !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "RESULT_ANALYSIS_REPLAN_CONTENT_INVALID" });
  const verification = verifyResultAnalysis(generation?.content || {});
  if (verification.status !== "passed" || generation?.content?.status !== "draft" || generation?.content?.formalRecordWritten !== false || generation?.content?.sourceCandidateContentUsed !== false || generation?.content?.authoritativeInputBinding?.formalResultModified !== false) findings.push({ code: "RESULT_ANALYSIS_REPLAN_AUTHORITY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "RESULT_ANALYSIS_REPLAN_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_VERIFIER_VERSION, generatorVersion: CANDIDATE_RESULT_ANALYSIS_REPLAN_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, replanReturnId: replanReturn?.id, proposalCandidateVersionId: analysisInputs?.proposalCandidate?.currentVersion?.id, experimentResultId: analysisInputs?.experimentResult?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceRecordCoverage: expectedContent?.sourceRecordIds?.length ? (generation?.content?.sourceRecordIds || []).filter((id) => expectedContent.sourceRecordIds.includes(id)).length / expectedContent.sourceRecordIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
