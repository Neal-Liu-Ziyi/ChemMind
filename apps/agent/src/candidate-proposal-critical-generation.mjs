import crypto from "node:crypto";
import { buildExperimentProposal, verifyExperimentProposal } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION = "candidate-critical-experiment-proposal-generator-v1";
export const CANDIDATE_PROPOSAL_CRITICAL_VERIFIER_VERSION = "candidate-critical-experiment-proposal-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();

export function bindExperimentProposalDesign(candidate, formalHypothesis, design) {
  if (!formalHypothesis?.id || formalHypothesis.status === "retired" || candidate?.currentVersion?.content?.hypothesisArtifactId !== formalHypothesis.id || design?.hypothesisId !== formalHypothesis.id || design?.researcherConfirmed !== true) throw new Error("Proposal replacement requires the exact active formal Hypothesis and confirmed design");
  const sourceSpanIds = unique(candidate.currentVersion.sourceSpanIds || []);
  if (!sourceSpanIds.length || hash(sourceSpanIds) !== hash(unique(design.sourceSpanIds || []))) throw new Error("Proposal replacement Source lineage is invalid");
  return { sourceSpanIds };
}

export function buildCanonicalExperimentProposalContent(runId, formalHypothesis, design) {
  const proposal = buildExperimentProposal({
    runId,
    hypothesisArtifactId: formalHypothesis.id,
    hypothesisStatement: formalHypothesis.statement,
    objective: design.objective,
    variable: design.variable,
    baselineValue: design.baselineValue,
    testValue: design.testValue,
    fixedVariables: design.fixedVariables,
    controls: design.controls,
    measurement: design.measurement,
    expectedOutcome: design.expectedOutcome,
    falsifyingOutcome: design.falsifyingOutcome,
    rationale: design.rationale,
    sourceSpanIds: design.sourceSpanIds,
    safetyBoundaries: design.safetyBoundaries,
    stopConditions: design.stopConditions
  });
  return { ...proposal, researcherDesignConfirmed: true, sourceCandidateContentUsed: false };
}

export function buildCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design }) {
  if (!action?.id || action.route !== "regenerate" || candidate?.artifactType !== "experiment-proposal" || candidate?.currentVersion?.id !== action.candidateVersionId || finding?.id !== action.findingId || finding?.classification !== "critically-flawed" || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief?.version) !== Number(run.researchBriefVersion)) throw new Error("Critical Experiment Proposal replacement binding is invalid");
  const { sourceSpanIds } = bindExperimentProposalDesign(candidate, formalHypothesis, design);
  const content = buildCanonicalExperimentProposalContent(run.id, formalHypothesis, design);
  const descriptor = { generatorVersion: CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, discardedCandidateVersionId: candidate.currentVersion.id, discardedCandidateContentHash: candidate.currentVersion.contentHash, findingId: finding.id, findingHash: finding.findingHash, runId: run.id, runStateVersion: Number(run.stateVersion), researchBriefId: brief.id, researchBriefVersion: Number(brief.version), formalHypothesisId: formalHypothesis.id, formalHypothesisHash: hash({ id: formalHypothesis.id, title: formalHypothesis.title, statement: formalHypothesis.statement, status: formalHypothesis.status, confidence: formalHypothesis.confidence }), designHash: hash(design), sourceSpanIds, contentHash: hash(content), changedFields: ["__fullReplacement__"], sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "PROPOSAL_GENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.discardedCandidateVersionId !== candidate?.currentVersion?.id || generation?.discardedCandidateContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== finding?.id || generation?.findingHash !== finding?.findingHash || generation?.runId !== run?.id || Number(generation?.runStateVersion) !== Number(run?.stateVersion) || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version) || generation?.formalHypothesisId !== formalHypothesis?.id || generation?.formalHypothesisHash !== hash({ id: formalHypothesis?.id, title: formalHypothesis?.title, statement: formalHypothesis?.statement, status: formalHypothesis?.status, confidence: formalHypothesis?.confidence }) || generation?.designHash !== hash(design)) findings.push({ code: "PROPOSAL_GENERATION_BINDING_INVALID" });
  let sourceSpanIds = [];
  try { sourceSpanIds = bindExperimentProposalDesign(candidate, formalHypothesis, design).sourceSpanIds; } catch { findings.push({ code: "PROPOSAL_DESIGN_BINDING_INVALID" }); }
  if (hash(generation?.sourceSpanIds || []) !== hash(sourceSpanIds)) findings.push({ code: "PROPOSAL_SOURCE_BINDING_INVALID" });
  let expectedContent = null;
  try { expectedContent = buildCanonicalExperimentProposalContent(run?.id, formalHypothesis || {}, design || {}); } catch { findings.push({ code: "PROPOSAL_DESIGN_INVALID" }); }
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || generation?.sourceCandidateContentUsed !== false || generation?.content?.sourceCandidateContentUsed !== false || hash(generation?.changedFields || []) !== hash(["__fullReplacement__"]) || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "PROPOSAL_CONTENT_INVALID" });
  const verification = verifyExperimentProposal(generation?.content || {});
  if (verification.status !== "passed" || generation?.content?.executionAuthority !== "researcher-only" || generation?.content?.formalRecordWritten !== false || generation?.content?.researcherDesignConfirmed !== true || !(generation?.content?.experiment?.controls || []).length || !(generation?.content?.safetyBoundaries || []).length || !(generation?.content?.stopConditions || []).length) findings.push({ code: "PROPOSAL_AUTHORITY_OR_COMPLETENESS_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "PROPOSAL_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_PROPOSAL_CRITICAL_VERIFIER_VERSION, generatorVersion: CANDIDATE_PROPOSAL_CRITICAL_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, findingId: finding?.id, formalHypothesisId: formalHypothesis?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: sourceSpanIds.length ? (generation?.content?.sourceSpanIds || []).filter((id) => sourceSpanIds.includes(id)).length / sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
