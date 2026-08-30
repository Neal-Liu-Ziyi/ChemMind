import crypto from "node:crypto";
import { bindHypothesisEvidence, buildCanonicalHypothesisCandidateContent } from "./candidate-hypothesis-critical-generation.mjs";
import { verifyResearchDrafts } from "./research-draft-builder.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION = "source-supported-hypothesis-draft-generator-v1";
export const CANDIDATE_HYPOTHESIS_REGENERATION_VERIFIER_VERSION = "source-supported-hypothesis-draft-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();
const sourceId = (span) => `${span.documentId}:p${span.pageNumber}`;
const OUTPUT_FIELDS = ["draftVersion", "runId", "title", "statement", "status", "confidence", "evidenceDraftArtifactId", "evidenceLinks", "opposingEvidenceLinks", "sourceSpanIds", "variables", "limitations", "formalRecordWritten", "assertionStatus", "causalStatus", "falsifiers", "sourceCitations", "sourceCandidateContentUsed", "additionalEvidenceLinks", "retrievalSupport"];

function bindRetrieval(retrievalReturn, retrievalArtifact) {
  const sourceSpanIds = unique(retrievalReturn?.sourceSpanIds || []);
  const spans = new Map((retrievalArtifact?.content?.sourceSpans || []).map((span) => [sourceId(span), span]));
  if (!retrievalReturn?.returnHash || retrievalArtifact?.id !== retrievalReturn?.artifactId || !sourceSpanIds.length || sourceSpanIds.some((id) => !spans.has(id))) throw new Error("Hypothesis regeneration requires the exact approved Retrieval Return");
  const citations = sourceSpanIds.map((id) => {
    const span = spans.get(id);
    const text = String(span.textContent || "");
    const result = (retrievalArtifact.content?.results || []).find((item) => item.documentId === span.documentId && Number(item.pageNumber) === Number(span.pageNumber));
    const proposed = String(result?.quote || result?.context || "").trim();
    const quote = proposed && text.includes(proposed) ? proposed : text.trim().slice(0, 500);
    if (!quote || !text.includes(quote)) throw new Error("Hypothesis Retrieval support requires an exact quote");
    return { sourceSpanId: id, documentId: span.documentId, documentTitle: span.documentTitle, pageNumber: Number(span.pageNumber), assertionStatus: "reported", quote };
  });
  return { sourceSpanIds, citations };
}

function supportedContent(runId, evidenceArtifact, retrievalReturn, retrievalArtifact) {
  const base = buildCanonicalHypothesisCandidateContent(runId, evidenceArtifact);
  const retrieval = bindRetrieval(retrievalReturn, retrievalArtifact);
  return {
    ...base,
    sourceSpanIds: unique([...(base.sourceSpanIds || []), ...retrieval.sourceSpanIds]),
    sourceCitations: [...(base.sourceCitations || []), ...retrieval.citations],
    limitations: unique([...(base.limitations || []), "retrieval-support-not-causal-proof"]),
    additionalEvidenceLinks: [{ artifactId: retrievalArtifact.id, relationship: "supporting-source-return", sourceSpanIds: retrieval.sourceSpanIds, causalVariableIntroduced: false }],
    retrievalSupport: { retrievalReturnId: retrievalReturn.id, retrievalArtifactId: retrievalArtifact.id, sourceSpanIds: retrieval.sourceSpanIds, causalVariableIntroduced: false }
  };
}

export function buildSourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact }) {
  if (!action?.id || action.route !== "retrieve" || candidate?.artifactType !== "hypothesis-draft" || candidate?.currentVersion?.id !== action.candidateVersionId || retrievalReturn?.actionId !== action.id || retrievalArtifact?.content?.candidateAction?.actionId !== action.id || run?.id !== action.runId) throw new Error("Hypothesis Retrieval regeneration binding is invalid");
  const evidenceBinding = bindHypothesisEvidence(candidate, evidenceArtifact);
  const retrievalBinding = bindRetrieval(retrievalReturn, retrievalArtifact);
  const content = supportedContent(run.id, evidenceArtifact, retrievalReturn, retrievalArtifact);
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Hypothesis Retrieval regeneration produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, runId: run.id, evidenceDraftArtifactId: evidenceArtifact.id, evidenceDraftArtifactVersion: Number(evidenceArtifact.version), evidenceDraftContentHash: hash(evidenceArtifact.content), retrievalReturnId: retrievalReturn.id, retrievalReturnHash: retrievalReturn.returnHash, retrievalArtifactId: retrievalArtifact.id, evidenceSourceSpanIds: evidenceBinding.sourceSpanIds, retrievalSourceSpanIds: retrievalBinding.sourceSpanIds, sourceSpanIds: content.sourceSpanIds, contentHash: hash(content), changedFields, sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifySourceSupportedHypothesisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, evidenceArtifact, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "HYPOTHESIS_REGENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.runId !== run?.id || generation?.evidenceDraftArtifactId !== evidenceArtifact?.id || Number(generation?.evidenceDraftArtifactVersion) !== Number(evidenceArtifact?.version) || generation?.evidenceDraftContentHash !== hash(evidenceArtifact?.content) || generation?.retrievalReturnId !== retrievalReturn?.id || generation?.retrievalReturnHash !== retrievalReturn?.returnHash || generation?.retrievalArtifactId !== retrievalArtifact?.id) findings.push({ code: "HYPOTHESIS_REGENERATION_BINDING_INVALID" });
  let evidenceSources = [];
  let retrievalSources = [];
  try { evidenceSources = bindHypothesisEvidence(candidate, evidenceArtifact).sourceSpanIds; } catch { findings.push({ code: "HYPOTHESIS_REGENERATION_EVIDENCE_INVALID" }); }
  try { retrievalSources = bindRetrieval(retrievalReturn, retrievalArtifact).sourceSpanIds; } catch { findings.push({ code: "HYPOTHESIS_REGENERATION_RETRIEVAL_INVALID" }); }
  const expectedContent = supportedContent(run?.id, evidenceArtifact || {}, retrievalReturn || {}, retrievalArtifact || {});
  const expectedChangedFields = OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field]));
  if (hash(generation?.evidenceSourceSpanIds || []) !== hash(evidenceSources) || hash(generation?.retrievalSourceSpanIds || []) !== hash(retrievalSources) || hash(generation?.sourceSpanIds || []) !== hash(expectedContent.sourceSpanIds || [])) findings.push({ code: "HYPOTHESIS_REGENERATION_SOURCE_INVALID" });
  if (generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "HYPOTHESIS_REGENERATION_CONTENT_INVALID" });
  const reports = verifyResearchDrafts({ evidenceDraftArtifactId: evidenceArtifact?.id, hypothesisDraft: generation?.content || {}, structuredDraft: { evidenceDraftArtifactId: evidenceArtifact?.id, sourceSpanIds: evidenceSources, reactionRecords: [], formalRecordWritten: false } });
  if (reports.hypothesisReport.status !== "passed" || generation?.content?.causalStatus !== "not-established" || generation?.content?.assertionStatus !== "inferred" || Number(generation?.content?.confidence) > 0.4 || generation?.content?.retrievalSupport?.causalVariableIntroduced !== false || (generation?.content?.additionalEvidenceLinks || []).some((link) => link.causalVariableIntroduced !== false) || generation?.content?.formalRecordWritten !== false) findings.push({ code: "HYPOTHESIS_REGENERATION_CAUSAL_BOUNDARY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "HYPOTHESIS_REGENERATION_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_HYPOTHESIS_REGENERATION_VERIFIER_VERSION, generatorVersion: CANDIDATE_HYPOTHESIS_REGENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, retrievalReturnId: retrievalReturn?.id, evidenceDraftArtifactId: evidenceArtifact?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: expectedContent.sourceSpanIds?.length ? (generation?.content?.sourceSpanIds || []).filter((id) => expectedContent.sourceSpanIds.includes(id)).length / expectedContent.sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
