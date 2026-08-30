import crypto from "node:crypto";
import { buildCanonicalCriticalResultAnalysisContent, bindCriticalResultAnalysisInputs } from "./candidate-result-analysis-critical-generation.mjs";
import { verifyResultAnalysis } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION = "source-supported-result-analysis-generator-v1";
export const CANDIDATE_RESULT_ANALYSIS_REGENERATION_VERIFIER_VERSION = "source-supported-result-analysis-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();
const sourceId = (span) => `${span.documentId}:p${span.pageNumber}`;
const OUTPUT_FIELDS = ["analysisVersion", "runId", "proposalCandidateId", "proposalHash", "experimentResultId", "observedOutcome", "observedValue", "expectedValue", "tolerance", "deviation", "classification", "hypothesisImpact", "nextAction", "sourceRecordIds", "limitations", "status", "formalRecordWritten", "analysisHash", "authoritativeInputBinding", "sourceCandidateContentUsed", "additionalSourceSpanIds", "retrievalSupport"];

function bindAnalysisRetrieval(candidate, analysisInputs, retrievalReturn, retrievalArtifact, run) {
  bindCriticalResultAnalysisInputs({ run, ...analysisInputs });
  if (!retrievalReturn?.id || retrievalReturn.actionId !== retrievalArtifact?.content?.candidateAction?.actionId || retrievalArtifact?.id !== retrievalReturn.artifactId) throw new Error("Result Analysis Retrieval Return binding is invalid");
  const existingSourceIds = unique(candidate?.currentVersion?.sourceSpanIds || []);
  const retrievalSourceIds = unique(retrievalReturn.sourceSpanIds || []);
  const artifactSourceIds = new Set((retrievalArtifact?.content?.sourceSpans || []).map(sourceId));
  if (!retrievalSourceIds.length || retrievalSourceIds.some((id) => !artifactSourceIds.has(id))) throw new Error("Result Analysis Retrieval Source lineage is invalid");
  return { existingSourceIds, retrievalSourceIds, sourceSpanIds: unique([...existingSourceIds, ...retrievalSourceIds]) };
}

function supportedAnalysisContent({ run, analysisInputs, retrievalReturn, retrievalArtifact }) {
  const content = buildCanonicalCriticalResultAnalysisContent({ run, ...analysisInputs });
  const retrievalSourceIds = unique(retrievalReturn.sourceSpanIds || []);
  return {
    ...content,
    limitations: unique([...(content.limitations || []), "Additional Retrieval Sources are supporting context only and do not alter the formal Experiment Result or deterministic classification."]),
    additionalSourceSpanIds: retrievalSourceIds,
    retrievalSupport: {
      retrievalReturnId: retrievalReturn.id,
      retrievalArtifactId: retrievalArtifact.id,
      sourceSpanIds: retrievalSourceIds,
      formalResultModified: false,
      proposalSubstituted: false,
      scientificConclusionIntroducedByRetrieval: false
    }
  };
}

export function buildSourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, analysisInputs }) {
  if (!action?.id || action.route !== "retrieve" || candidate?.artifactType !== "result-analysis" || candidate?.currentVersion?.id !== action.candidateVersionId || retrievalReturn?.actionId !== action.id || run?.id !== action.runId) throw new Error("Result Analysis Retrieval regeneration Action binding is invalid");
  const binding = bindAnalysisRetrieval(candidate, analysisInputs, retrievalReturn, retrievalArtifact, run);
  const content = supportedAnalysisContent({ run, analysisInputs, retrievalReturn, retrievalArtifact });
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Result Analysis Retrieval regeneration produced no Candidate diff");
  const descriptor = {
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    parentCandidateVersionId: candidate.currentVersion.id,
    parentContentHash: candidate.currentVersion.contentHash,
    findingId: action.findingId,
    runId: run.id,
    proposalCandidateId: analysisInputs.proposalCandidate.id,
    proposalCandidateVersionId: analysisInputs.proposalCandidate.currentVersion.id,
    proposalContentHash: analysisInputs.proposalCandidate.currentVersion.contentHash,
    proposalApprovalId: analysisInputs.proposalApproval.id,
    proposalExperimentLinkHash: hash(analysisInputs.proposalExperimentLink),
    experimentResultId: analysisInputs.experimentResult.id,
    experimentResultHash: hash(analysisInputs.experimentResult),
    reactionRecordHash: hash(analysisInputs.reactionRecord),
    retrievalReturnId: retrievalReturn.id,
    retrievalReturnHash: retrievalReturn.returnHash,
    retrievalArtifactId: retrievalArtifact.id,
    existingSourceSpanIds: binding.existingSourceIds,
    retrievalSourceSpanIds: binding.retrievalSourceIds,
    sourceSpanIds: binding.sourceSpanIds,
    sourceRecordIds: content.sourceRecordIds,
    contentHash: hash(content),
    changedFields,
    sourceCandidateContentUsed: false,
    formalResultModified: false,
    proposalSubstituted: false,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifySourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, analysisInputs, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "RESULT_ANALYSIS_REGENERATION_HASH_INVALID" });
  const expectedBinding = {
    actionId: action?.id,
    candidateId: candidate?.id,
    parentCandidateVersionId: candidate?.currentVersion?.id,
    parentContentHash: candidate?.currentVersion?.contentHash,
    findingId: action?.findingId,
    runId: run?.id,
    proposalCandidateId: analysisInputs?.proposalCandidate?.id,
    proposalCandidateVersionId: analysisInputs?.proposalCandidate?.currentVersion?.id,
    proposalContentHash: analysisInputs?.proposalCandidate?.currentVersion?.contentHash,
    proposalApprovalId: analysisInputs?.proposalApproval?.id,
    proposalExperimentLinkHash: hash(analysisInputs?.proposalExperimentLink),
    experimentResultId: analysisInputs?.experimentResult?.id,
    experimentResultHash: hash(analysisInputs?.experimentResult),
    reactionRecordHash: hash(analysisInputs?.reactionRecord),
    retrievalReturnId: retrievalReturn?.id,
    retrievalReturnHash: retrievalReturn?.returnHash,
    retrievalArtifactId: retrievalArtifact?.id
  };
  if (Object.entries(expectedBinding).some(([key, value]) => generation?.[key] !== value)) findings.push({ code: "RESULT_ANALYSIS_REGENERATION_BINDING_INVALID" });
  let binding = { existingSourceIds: [], retrievalSourceIds: [], sourceSpanIds: [] };
  let expectedContent = null;
  try {
    binding = bindAnalysisRetrieval(candidate, analysisInputs, retrievalReturn, retrievalArtifact, run);
    expectedContent = supportedAnalysisContent({ run, analysisInputs, retrievalReturn, retrievalArtifact });
  } catch {
    findings.push({ code: "RESULT_ANALYSIS_REGENERATION_SOURCE_INVALID" });
  }
  const expectedChangedFields = expectedContent ? OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field])) : [];
  if (hash(generation?.existingSourceSpanIds || []) !== hash(binding.existingSourceIds) || hash(generation?.retrievalSourceSpanIds || []) !== hash(binding.retrievalSourceIds) || hash(generation?.sourceSpanIds || []) !== hash(binding.sourceSpanIds)) findings.push({ code: "RESULT_ANALYSIS_REGENERATION_SOURCE_INVALID" });
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.sourceRecordIds || []) !== hash(expectedContent?.sourceRecordIds || []) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || generation?.formalResultModified !== false || generation?.proposalSubstituted !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "RESULT_ANALYSIS_REGENERATION_CONTENT_INVALID" });
  const verification = verifyResultAnalysis(generation?.content || {});
  if (verification.status !== "passed" || generation?.content?.status !== "draft" || generation?.content?.formalRecordWritten !== false || generation?.content?.sourceCandidateContentUsed !== false || generation?.content?.retrievalSupport?.formalResultModified !== false || generation?.content?.retrievalSupport?.proposalSubstituted !== false || generation?.content?.retrievalSupport?.scientificConclusionIntroducedByRetrieval !== false) findings.push({ code: "RESULT_ANALYSIS_REGENERATION_AUTHORITY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "RESULT_ANALYSIS_REGENERATION_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATION_VERIFIER_VERSION, generatorVersion: CANDIDATE_RESULT_ANALYSIS_REGENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, retrievalReturnId: retrievalReturn?.id, proposalCandidateVersionId: analysisInputs?.proposalCandidate?.currentVersion?.id, experimentResultId: analysisInputs?.experimentResult?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: binding.retrievalSourceIds.length ? (generation?.content?.additionalSourceSpanIds || []).filter((id) => binding.retrievalSourceIds.includes(id)).length / binding.retrievalSourceIds.length : 0, sourceRecordCoverage: expectedContent?.sourceRecordIds?.length ? (generation?.content?.sourceRecordIds || []).filter((id) => expectedContent.sourceRecordIds.includes(id)).length / expectedContent.sourceRecordIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
