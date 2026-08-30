import crypto from "node:crypto";
import { analyzeExperimentResult, verifyResultAnalysis } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION = "candidate-critical-result-analysis-generator-v1";
export const CANDIDATE_RESULT_ANALYSIS_CRITICAL_VERIFIER_VERSION = "candidate-critical-result-analysis-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;

function formalObservedValue(proposal, reactionRecord) {
  const measurement = String(proposal?.experiment?.measurement || "").toLowerCase();
  if (measurement.includes("yield") && reactionRecord?.yieldPercent != null && Number.isFinite(Number(reactionRecord.yieldPercent))) return { value: Number(reactionRecord.yieldPercent), source: "formal-reaction-yield-percent" };
  if (measurement.includes("selectivity") && reactionRecord?.selectivityPercent != null && Number.isFinite(Number(reactionRecord.selectivityPercent))) return { value: Number(reactionRecord.selectivityPercent), source: "formal-reaction-selectivity-percent" };
  return { value: null, source: "formal-result-outcome-text" };
}

export function bindCriticalResultAnalysisInputs({ run, proposalCandidate, proposalApproval, proposalExperimentLink, experimentResult, reactionRecord }) {
  const proposalVersion = proposalCandidate?.currentVersion;
  if (!run?.id || proposalCandidate?.runId !== run.id || proposalCandidate?.artifactType !== "experiment-proposal" || !proposalVersion?.id || proposalApproval?.runId !== run.id || proposalApproval?.candidateId !== proposalCandidate.id || proposalApproval?.candidateVersionId !== proposalVersion.id || proposalApproval?.approvalType !== "experiment-proposal" || proposalApproval?.status !== "approved" || proposalApproval?.researcherConfirmed !== true) throw new Error("Critical Result Analysis requires the exact approved Proposal Version");
  if (proposalExperimentLink?.runId !== run.id || proposalExperimentLink?.proposalCandidateId !== proposalCandidate.id || proposalExperimentLink?.proposalCandidateVersionId !== proposalVersion.id || proposalExperimentLink?.proposalHash !== proposalVersion.content?.proposalHash || proposalExperimentLink?.executionAuthority !== "researcher-only") throw new Error("Critical Result Analysis Proposal/Experiment link is invalid");
  if (!experimentResult?.id || experimentResult.projectId !== run.projectId || experimentResult.experimentId !== proposalExperimentLink.experimentId || experimentResult.researcherConfirmed !== true || experimentResult.immutable !== true || !experimentResult.evidenceId || !experimentResult.reactionId || reactionRecord?.id !== experimentResult.reactionId || reactionRecord?.projectId !== run.projectId || reactionRecord?.immutable !== true) throw new Error("Critical Result Analysis requires the linked researcher-confirmed formal Result");
  const sourceRecordIds = [...new Set([experimentResult.evidenceId, experimentResult.reactionId])].sort();
  const observed = formalObservedValue(proposalVersion.content, reactionRecord);
  return { proposalVersion, sourceRecordIds, observed };
}

export function buildCanonicalCriticalResultAnalysisContent({ run, proposalCandidate, proposalApproval, proposalExperimentLink, experimentResult, reactionRecord }) {
  const binding = bindCriticalResultAnalysisInputs({ run, proposalCandidate, proposalApproval, proposalExperimentLink, experimentResult, reactionRecord });
  const observedOutcome = experimentResult.summary || experimentResult.reactionOutcome || experimentResult.hypothesisOutcome;
  const limitations = [
    "Rebuilt only from the exact approved Proposal and researcher-confirmed formal Experiment Result.",
    ...(binding.observed.value == null ? ["No matching formal numeric measurement was available; classification uses the researcher-confirmed outcome text."] : ["The approved Proposal does not define a canonical numeric expectation, so no numeric deviation is inferred."])
  ];
  const analysis = analyzeExperimentResult({
    runId: run.id,
    proposalCandidateId: proposalCandidate.id,
    proposal: binding.proposalVersion.content,
    experimentResultId: experimentResult.id,
    observedOutcome,
    observedValue: binding.observed.value,
    expectedValue: null,
    tolerance: null,
    sourceRecordIds: binding.sourceRecordIds,
    limitations
  });
  return {
    ...analysis,
    authoritativeInputBinding: {
      proposalCandidateVersionId: binding.proposalVersion.id,
      proposalApprovalId: proposalApproval.id,
      proposalExperimentLinkId: proposalExperimentLink.id,
      experimentResultId: experimentResult.id,
      evidenceId: experimentResult.evidenceId,
      reactionId: experimentResult.reactionId,
      observedValueSource: binding.observed.source,
      formalResultModified: false
    },
    sourceCandidateContentUsed: false
  };
}

export function buildCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs }) {
  if (!action?.id || action.route !== "regenerate" || candidate?.artifactType !== "result-analysis" || candidate?.currentVersion?.id !== action.candidateVersionId || finding?.id !== action.findingId || finding?.classification !== "critically-flawed" || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief?.version) !== Number(run.researchBriefVersion)) throw new Error("Critical Result Analysis replacement binding is invalid");
  const content = buildCanonicalCriticalResultAnalysisContent({ run, ...analysisInputs });
  const descriptor = {
    generatorVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    discardedCandidateVersionId: candidate.currentVersion.id,
    discardedCandidateContentHash: candidate.currentVersion.contentHash,
    findingId: finding.id,
    findingHash: finding.findingHash,
    runId: run.id,
    runStateVersion: Number(run.stateVersion),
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
    changedFields: ["__fullReplacement__"],
    sourceCandidateContentUsed: false,
    formalResultModified: false,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...descriptor, content, sourceSpanIds: [], generationHash: hash(descriptor) };
}

export function verifyCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "sourceSpanIds", "generationHash"].includes(key))))) findings.push({ code: "RESULT_ANALYSIS_GENERATION_HASH_INVALID" });
  const expectedBinding = {
    actionId: action?.id,
    candidateId: candidate?.id,
    discardedCandidateVersionId: candidate?.currentVersion?.id,
    discardedCandidateContentHash: candidate?.currentVersion?.contentHash,
    findingId: finding?.id,
    findingHash: finding?.findingHash,
    runId: run?.id,
    runStateVersion: Number(run?.stateVersion),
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
  if (Object.entries(expectedBinding).some(([key, value]) => generation?.[key] !== value)) findings.push({ code: "RESULT_ANALYSIS_GENERATION_BINDING_INVALID" });
  let expectedContent = null;
  try { expectedContent = buildCanonicalCriticalResultAnalysisContent({ run, ...(analysisInputs || {}) }); } catch { findings.push({ code: "RESULT_ANALYSIS_AUTHORITATIVE_INPUT_INVALID" }); }
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.sourceRecordIds || []) !== hash(expectedContent?.sourceRecordIds || []) || (generation?.sourceSpanIds || []).length || hash(generation?.changedFields || []) !== hash(["__fullReplacement__"]) || generation?.sourceCandidateContentUsed !== false || generation?.formalResultModified !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "RESULT_ANALYSIS_GENERATION_CONTENT_INVALID" });
  const verification = verifyResultAnalysis(generation?.content || {});
  if (verification.status !== "passed" || generation?.content?.status !== "draft" || generation?.content?.formalRecordWritten !== false || generation?.content?.sourceCandidateContentUsed !== false || generation?.content?.authoritativeInputBinding?.formalResultModified !== false) findings.push({ code: "RESULT_ANALYSIS_AUTHORITY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "RESULT_ANALYSIS_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_VERIFIER_VERSION, generatorVersion: CANDIDATE_RESULT_ANALYSIS_CRITICAL_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, findingId: finding?.id, proposalCandidateVersionId: analysisInputs?.proposalCandidate?.currentVersion?.id, experimentResultId: analysisInputs?.experimentResult?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceRecordCoverage: expectedContent?.sourceRecordIds?.length ? (generation?.content?.sourceRecordIds || []).filter((id) => expectedContent.sourceRecordIds.includes(id)).length / expectedContent.sourceRecordIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
