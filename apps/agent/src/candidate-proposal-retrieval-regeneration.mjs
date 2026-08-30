import crypto from "node:crypto";
import { buildCanonicalExperimentProposalContent } from "./candidate-proposal-critical-generation.mjs";
import { verifyExperimentProposal } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_PROPOSAL_REGENERATOR_VERSION = "source-supported-experiment-proposal-generator-v1";
export const CANDIDATE_PROPOSAL_REGENERATION_VERIFIER_VERSION = "source-supported-experiment-proposal-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();
const sourceId = (span) => `${span.documentId}:p${span.pageNumber}`;
const OUTPUT_FIELDS = ["proposalVersion", "runId", "hypothesisArtifactId", "hypothesisStatement", "objective", "experiment", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "executionAuthority", "status", "formalRecordWritten", "proposalHash", "researcherDesignConfirmed", "sourceCandidateContentUsed", "retrievalSupport"];

function bindRetrievalDesign(candidate, formalHypothesis, design, retrievalReturn, retrievalArtifact) {
  if (!formalHypothesis?.id || formalHypothesis.status === "retired" || candidate?.currentVersion?.content?.hypothesisArtifactId !== formalHypothesis.id || design?.hypothesisId !== formalHypothesis.id || design?.researcherConfirmed !== true || !retrievalReturn?.returnHash || retrievalArtifact?.id !== retrievalReturn?.artifactId || retrievalArtifact?.content?.candidateAction?.actionId !== retrievalReturn?.actionId) throw new Error("Proposal Retrieval regeneration binding is invalid");
  const existingSourceIds = unique(candidate.currentVersion.sourceSpanIds || []);
  const retrievalSourceIds = unique(retrievalReturn.sourceSpanIds || []);
  const artifactSourceIds = new Set((retrievalArtifact.content?.sourceSpans || []).map(sourceId));
  if (!existingSourceIds.length || !retrievalSourceIds.length || retrievalSourceIds.some((id) => !artifactSourceIds.has(id))) throw new Error("Proposal Retrieval Source lineage is invalid");
  const sourceSpanIds = unique([...existingSourceIds, ...retrievalSourceIds]);
  if (hash(sourceSpanIds) !== hash(unique(design.sourceSpanIds || []))) throw new Error("Proposal design Sources must equal the Candidate and Retrieval Source union");
  return { existingSourceIds, retrievalSourceIds, sourceSpanIds };
}

function supportedProposalContent(runId, formalHypothesis, design, retrievalReturn, retrievalArtifact) {
  const content = buildCanonicalExperimentProposalContent(runId, formalHypothesis, design);
  return { ...content, retrievalSupport: { retrievalReturnId: retrievalReturn.id, retrievalArtifactId: retrievalArtifact.id, sourceSpanIds: unique(retrievalReturn.sourceSpanIds || []), experimentVariablesIntroducedBy: "researcher-confirmed-design", automaticDesignChange: false } };
}

export function buildSourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design }) {
  if (!action?.id || action.route !== "retrieve" || candidate?.artifactType !== "experiment-proposal" || candidate?.currentVersion?.id !== action.candidateVersionId || retrievalReturn?.actionId !== action.id || run?.id !== action.runId) throw new Error("Proposal Retrieval regeneration Action binding is invalid");
  const binding = bindRetrievalDesign(candidate, formalHypothesis, design, retrievalReturn, retrievalArtifact);
  const content = supportedProposalContent(run.id, formalHypothesis, design, retrievalReturn, retrievalArtifact);
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Proposal Retrieval regeneration produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_PROPOSAL_REGENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, runId: run.id, formalHypothesisId: formalHypothesis.id, formalHypothesisHash: hash({ id: formalHypothesis.id, title: formalHypothesis.title, statement: formalHypothesis.statement, status: formalHypothesis.status, confidence: formalHypothesis.confidence }), designHash: hash(design), retrievalReturnId: retrievalReturn.id, retrievalReturnHash: retrievalReturn.returnHash, retrievalArtifactId: retrievalArtifact.id, existingSourceSpanIds: binding.existingSourceIds, retrievalSourceSpanIds: binding.retrievalSourceIds, sourceSpanIds: binding.sourceSpanIds, contentHash: hash(content), changedFields, sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifySourceSupportedExperimentProposalRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, formalHypothesis, design, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_PROPOSAL_REGENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "PROPOSAL_REGENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.runId !== run?.id || generation?.formalHypothesisId !== formalHypothesis?.id || generation?.formalHypothesisHash !== hash({ id: formalHypothesis?.id, title: formalHypothesis?.title, statement: formalHypothesis?.statement, status: formalHypothesis?.status, confidence: formalHypothesis?.confidence }) || generation?.designHash !== hash(design) || generation?.retrievalReturnId !== retrievalReturn?.id || generation?.retrievalReturnHash !== retrievalReturn?.returnHash || generation?.retrievalArtifactId !== retrievalArtifact?.id) findings.push({ code: "PROPOSAL_REGENERATION_BINDING_INVALID" });
  let binding = { existingSourceIds: [], retrievalSourceIds: [], sourceSpanIds: [] };
  try { binding = bindRetrievalDesign(candidate, formalHypothesis, design, retrievalReturn, retrievalArtifact); } catch { findings.push({ code: "PROPOSAL_REGENERATION_SOURCE_INVALID" }); }
  if (hash(generation?.existingSourceSpanIds || []) !== hash(binding.existingSourceIds) || hash(generation?.retrievalSourceSpanIds || []) !== hash(binding.retrievalSourceIds) || hash(generation?.sourceSpanIds || []) !== hash(binding.sourceSpanIds)) findings.push({ code: "PROPOSAL_REGENERATION_SOURCE_INVALID" });
  let expectedContent = null;
  try { expectedContent = supportedProposalContent(run?.id, formalHypothesis || {}, design || {}, retrievalReturn || {}, retrievalArtifact || {}); } catch { findings.push({ code: "PROPOSAL_REGENERATION_DESIGN_INVALID" }); }
  const expectedChangedFields = expectedContent ? OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field])) : [];
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "PROPOSAL_REGENERATION_CONTENT_INVALID" });
  const verification = verifyExperimentProposal(generation?.content || {});
  if (verification.status !== "passed" || generation?.content?.executionAuthority !== "researcher-only" || generation?.content?.researcherDesignConfirmed !== true || generation?.content?.retrievalSupport?.automaticDesignChange !== false || generation?.content?.retrievalSupport?.experimentVariablesIntroducedBy !== "researcher-confirmed-design") findings.push({ code: "PROPOSAL_REGENERATION_AUTHORITY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "PROPOSAL_REGENERATION_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_PROPOSAL_REGENERATION_VERIFIER_VERSION, generatorVersion: CANDIDATE_PROPOSAL_REGENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, retrievalReturnId: retrievalReturn?.id, formalHypothesisId: formalHypothesis?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: binding.sourceSpanIds.length ? (generation?.content?.sourceSpanIds || []).filter((id) => binding.sourceSpanIds.includes(id)).length / binding.sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
