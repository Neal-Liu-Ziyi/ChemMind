import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_EVIDENCE_REGENERATOR_VERSION = "source-grounded-evidence-draft-generator-v1";
export const CANDIDATE_EVIDENCE_REGENERATION_VERIFIER_VERSION = "source-grounded-evidence-draft-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();
const sourceId = (span) => `${span.documentId}:p${span.pageNumber}`;

function exactQuote(span, artifact) {
  const result = (artifact.content?.results || []).find((item) => item.documentId === span.documentId && Number(item.pageNumber) === Number(span.pageNumber));
  return String(result?.quote || result?.context || span.textContent || "").trim().slice(0, 500);
}

function bindSources(retrievalReturn, retrievalArtifact) {
  const sourceSpanIds = unique(retrievalReturn?.sourceSpanIds || []);
  const spansById = new Map((retrievalArtifact?.content?.sourceSpans || []).map((span) => [sourceId(span), span]));
  if (!sourceSpanIds.length || sourceSpanIds.some((id) => !spansById.has(id))) throw new Error("Evidence regeneration requires every frozen Source Span");
  const spans = sourceSpanIds.map((id) => spansById.get(id));
  if (spans.some((span) => !exactQuote(span, retrievalArtifact))) throw new Error("Evidence regeneration Source Span has no exact quote");
  return { sourceSpanIds, spans };
}

function evidenceContent(spans, artifact) {
  return {
    title: "Source-grounded Evidence after approved retrieval",
    summary: `${spans.length} exact reported Source citation${spans.length === 1 ? "" : "s"} retrieved; no unsupported or inferred conclusion was added.`,
    limitations: ["Only exact retrieved quotes are asserted; missing chemistry remains unknown.", "This Evidence remains a Draft until researcher review."],
    sourceCitations: spans.map((span) => ({ sourceSpanId: sourceId(span), documentId: span.documentId, documentTitle: span.documentTitle, pageNumber: Number(span.pageNumber), assertionStatus: "reported", quote: exactQuote(span, artifact) }))
  };
}

export function buildSourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact }) {
  if (!action?.id || action.route !== "retrieve" || candidate?.artifactType !== "evidence-draft" || candidate?.currentVersion?.id !== action.candidateVersionId || !retrievalReturn?.returnHash || retrievalReturn.actionId !== action.id || retrievalArtifact?.id !== retrievalReturn.artifactId || retrievalArtifact?.content?.candidateAction?.actionId !== action.id) throw new Error("Evidence regeneration binding is invalid");
  const { sourceSpanIds, spans } = bindSources(retrievalReturn, retrievalArtifact);
  const content = evidenceContent(spans, retrievalArtifact);
  const changedFields = ["title", "summary", "limitations", "sourceCitations"].filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Evidence regeneration produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_EVIDENCE_REGENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, retrievalReturnId: retrievalReturn.id, retrievalReturnHash: retrievalReturn.returnHash, retrievalArtifactId: retrievalArtifact.id, sourceSpanIds, sourceRecordHashes: spans.map((span) => hash({ sourceSpanId: sourceId(span), quote: exactQuote(span, retrievalArtifact), textHash: hash(span.textContent || "") })), contentHash: hash(content), changedFields, sourceCandidateNarrativeUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifySourceGroundedEvidenceRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_EVIDENCE_REGENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "EVIDENCE_REGENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.retrievalReturnId !== retrievalReturn?.id || generation?.retrievalReturnHash !== retrievalReturn?.returnHash || generation?.retrievalArtifactId !== retrievalArtifact?.id) findings.push({ code: "EVIDENCE_REGENERATION_BINDING_INVALID" });
  let bound = { sourceSpanIds: [], spans: [] };
  try { bound = bindSources(retrievalReturn, retrievalArtifact); } catch { findings.push({ code: "EVIDENCE_REGENERATION_SOURCE_INVALID" }); }
  const expectedHashes = bound.spans.map((span) => hash({ sourceSpanId: sourceId(span), quote: exactQuote(span, retrievalArtifact), textHash: hash(span.textContent || "") }));
  if (hash(generation?.sourceSpanIds || []) !== hash(bound.sourceSpanIds) || hash(generation?.sourceRecordHashes || []) !== hash(expectedHashes)) findings.push({ code: "EVIDENCE_REGENERATION_SOURCE_INVALID" });
  const expectedContent = evidenceContent(bound.spans, retrievalArtifact);
  const expectedChangedFields = ["title", "summary", "limitations", "sourceCitations"].filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field]));
  if (generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateNarrativeUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "EVIDENCE_REGENERATION_CONTENT_INVALID" });
  const citations = generation?.content?.sourceCitations || [];
  if (citations.length !== bound.spans.length || citations.some((citation, index) => citation.assertionStatus !== "reported" || citation.sourceSpanId !== bound.sourceSpanIds[index] || citation.quote !== exactQuote(bound.spans[index], retrievalArtifact))) findings.push({ code: "EVIDENCE_REGENERATION_CITATION_INVALID" });
  if (!Array.isArray(generation?.content?.limitations) || generation.content.limitations.length < 2) findings.push({ code: "EVIDENCE_REGENERATION_LIMITATIONS_REQUIRED" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "EVIDENCE_REGENERATION_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_EVIDENCE_REGENERATION_VERIFIER_VERSION, generatorVersion: CANDIDATE_EVIDENCE_REGENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, retrievalReturnId: retrievalReturn?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: bound.sourceSpanIds.length ? citations.filter((citation) => bound.sourceSpanIds.includes(citation.sourceSpanId)).length / bound.sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
