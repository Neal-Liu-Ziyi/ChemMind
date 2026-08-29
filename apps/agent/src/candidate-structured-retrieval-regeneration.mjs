import crypto from "node:crypto";
import { buildCanonicalStructuredCandidateContent } from "./candidate-structured-critical-generation.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_STRUCTURED_REGENERATOR_VERSION = "source-grounded-structured-extraction-generator-v1";
export const CANDIDATE_STRUCTURED_REGENERATION_VERIFIER_VERSION = "source-grounded-structured-extraction-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();
const sourceId = (span) => `${span.documentId}:p${span.pageNumber}`;
const OUTPUT_FIELDS = ["components", "conditions", "unknowns", "sourceCitations", "citationReports", "extractionVersions", "sourceCandidateContentUsed"];

function bindRetrievedSources(retrievalReturn, retrievalArtifact) {
  const sourceSpanIds = unique(retrievalReturn?.sourceSpanIds || []);
  const spansById = new Map((retrievalArtifact?.content?.sourceSpans || []).map((span) => [sourceId(span), span]));
  if (!sourceSpanIds.length || sourceSpanIds.some((id) => !spansById.has(id))) throw new Error("Structured regeneration requires every frozen Source Span");
  const records = sourceSpanIds.map((id) => {
    const span = spansById.get(id);
    const textContent = String(span.textContent || "");
    const result = (retrievalArtifact.content?.results || []).find((item) => item.documentId === span.documentId && Number(item.pageNumber) === Number(span.pageNumber));
    const proposed = String(result?.quote || result?.context || "").trim();
    const quote = proposed && textContent.includes(proposed) ? proposed : textContent.trim().slice(0, 500);
    if (!quote || !textContent.includes(quote)) throw new Error("Structured regeneration requires an exact Source quote");
    return { sourceSpanId: id, documentId: span.documentId, documentTitle: span.documentTitle, pageNumber: Number(span.pageNumber), quote, textContent };
  });
  return { sourceSpanIds, records };
}

export async function buildSourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact }) {
  if (!action?.id || action.route !== "retrieve" || candidate?.artifactType !== "structured-extraction" || candidate?.currentVersion?.id !== action.candidateVersionId || !retrievalReturn?.returnHash || retrievalReturn.actionId !== action.id || retrievalArtifact?.id !== retrievalReturn.artifactId || retrievalArtifact?.content?.candidateAction?.actionId !== action.id) throw new Error("Structured regeneration binding is invalid");
  const { sourceSpanIds, records } = bindRetrievedSources(retrievalReturn, retrievalArtifact);
  const content = await buildCanonicalStructuredCandidateContent(records);
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Structured regeneration produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_STRUCTURED_REGENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, retrievalReturnId: retrievalReturn.id, retrievalReturnHash: retrievalReturn.returnHash, retrievalArtifactId: retrievalArtifact.id, sourceSpanIds, sourceRecordHashes: records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) })), contentHash: hash(content), changedFields, sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export async function verifySourceGroundedStructuredRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_STRUCTURED_REGENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "STRUCTURED_REGENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.retrievalReturnId !== retrievalReturn?.id || generation?.retrievalReturnHash !== retrievalReturn?.returnHash || generation?.retrievalArtifactId !== retrievalArtifact?.id) findings.push({ code: "STRUCTURED_REGENERATION_BINDING_INVALID" });
  let bound = { sourceSpanIds: [], records: [] };
  try { bound = bindRetrievedSources(retrievalReturn, retrievalArtifact); } catch { findings.push({ code: "STRUCTURED_REGENERATION_SOURCE_INVALID" }); }
  const expectedHashes = bound.records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) }));
  if (hash(generation?.sourceSpanIds || []) !== hash(bound.sourceSpanIds) || hash(generation?.sourceRecordHashes || []) !== hash(expectedHashes)) findings.push({ code: "STRUCTURED_REGENERATION_SOURCE_INVALID" });
  let expectedContent = null;
  try { expectedContent = await buildCanonicalStructuredCandidateContent(bound.records); } catch { findings.push({ code: "STRUCTURED_REGENERATION_CITATION_INVALID" }); }
  const expectedChangedFields = expectedContent ? OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field])) : [];
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "STRUCTURED_REGENERATION_CONTENT_INVALID" });
  if ((generation?.content?.components || []).some((component) => !component.rawSmiles || !["substrate", "product"].includes(component.role))) findings.push({ code: "STRUCTURED_REGENERATION_COMPONENT_GUESSED" });
  if ((generation?.content?.citationReports || []).some((report) => report.status !== "passed" || report.classification !== "correct")) findings.push({ code: "STRUCTURED_REGENERATION_CITATION_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "STRUCTURED_REGENERATION_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_STRUCTURED_REGENERATION_VERIFIER_VERSION, generatorVersion: CANDIDATE_STRUCTURED_REGENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, retrievalReturnId: retrievalReturn?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: bound.sourceSpanIds.length ? (generation?.content?.citationReports || []).filter((item) => bound.sourceSpanIds.includes(item.sourceSpanId)).length / bound.sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
