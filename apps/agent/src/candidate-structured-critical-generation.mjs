import crypto from "node:crypto";
import { extractStructuredChemistry } from "./chemistry-extractor.mjs";
import { verifyStructuredExtractionCitations } from "./citation-verifier.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION = "candidate-critical-structured-extraction-generator-v1";
export const CANDIDATE_STRUCTURED_CRITICAL_VERIFIER_VERSION = "candidate-critical-structured-extraction-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();

export function bindStructuredCandidateSources(candidate, sourceRecords) {
  const sourceSpanIds = unique(candidate?.currentVersion?.sourceSpanIds || []);
  const recordsById = new Map(sourceRecords.map((record) => [record.sourceSpanId, record]));
  if (!sourceSpanIds.length || recordsById.size !== sourceRecords.length || sourceSpanIds.length !== recordsById.size || sourceSpanIds.some((id) => !recordsById.has(id))) throw new Error("Structured replacement requires the exact Candidate Source set");
  const records = sourceSpanIds.map((id) => recordsById.get(id));
  if (records.some((record) => !record.quote || !record.textContent?.includes(record.quote))) throw new Error("Structured replacement requires exact verified Source quotes");
  return { sourceSpanIds, records };
}

export async function buildCanonicalStructuredCandidateContent(records) {
  const extractions = await Promise.all(records.map((record) => extractStructuredChemistry({ sourceSpan: record, sourceSpanId: record.sourceSpanId })));
  const citationReports = extractions.map((extraction, index) => verifyStructuredExtractionCitations({ extraction, sourceSpan: records[index] }));
  if (citationReports.some((report) => report.status !== "passed" || report.classification !== "correct")) throw new Error("Structured replacement field-level Citation Verification failed");
  return {
    components: extractions.flatMap((extraction) => [
      ...(extraction.substrates || []).map((component) => ({ sourceSpanId: extraction.sourceSpanId, role: "substrate", ...component })),
      ...(extraction.products || []).map((component) => ({ sourceSpanId: extraction.sourceSpanId, role: "product", ...component }))
    ]),
    conditions: extractions.map((extraction) => ({ sourceSpanId: extraction.sourceSpanId, ...extraction.conditions })),
    unknowns: unique(extractions.flatMap((extraction) => extraction.unknowns || [])),
    sourceCitations: records.map((record) => ({ sourceSpanId: record.sourceSpanId, documentId: record.documentId, documentTitle: record.documentTitle, pageNumber: Number(record.pageNumber), assertionStatus: "reported", quote: record.quote })),
    citationReports,
    extractionVersions: unique(extractions.map((extraction) => extraction.extractionVersion)),
    sourceCandidateContentUsed: false
  };
}

export async function buildCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords = [] }) {
  if (!action?.id || action.route !== "regenerate" || candidate?.artifactType !== "structured-extraction" || candidate?.currentVersion?.id !== action.candidateVersionId || finding?.id !== action.findingId || finding?.classification !== "critically-flawed" || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief?.version) !== Number(run.researchBriefVersion)) throw new Error("Critical Structured Extraction replacement binding is invalid");
  const { sourceSpanIds, records } = bindStructuredCandidateSources(candidate, sourceRecords);
  const content = await buildCanonicalStructuredCandidateContent(records);
  const descriptor = { generatorVersion: CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, discardedCandidateVersionId: candidate.currentVersion.id, discardedCandidateContentHash: candidate.currentVersion.contentHash, findingId: finding.id, findingHash: finding.findingHash, runId: run.id, runStateVersion: Number(run.stateVersion), researchBriefId: brief.id, researchBriefVersion: Number(brief.version), sourceSpanIds, sourceRecordHashes: records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) })), contentHash: hash(content), changedFields: ["__fullReplacement__"], sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export async function verifyCriticalStructuredExtractionReplacement({ action, candidate, finding, run, brief, sourceRecords = [], generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "STRUCTURED_GENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.discardedCandidateVersionId !== candidate?.currentVersion?.id || generation?.discardedCandidateContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== finding?.id || generation?.findingHash !== finding?.findingHash || generation?.runId !== run?.id || Number(generation?.runStateVersion) !== Number(run?.stateVersion) || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version)) findings.push({ code: "STRUCTURED_GENERATION_BINDING_INVALID" });
  let bound = { sourceSpanIds: [], records: [] };
  try { bound = bindStructuredCandidateSources(candidate, sourceRecords); } catch { findings.push({ code: "STRUCTURED_SOURCE_BINDING_INVALID" }); }
  const expectedHashes = bound.records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) }));
  if (hash(generation?.sourceSpanIds || []) !== hash(bound.sourceSpanIds) || hash(generation?.sourceRecordHashes || []) !== hash(expectedHashes)) findings.push({ code: "STRUCTURED_SOURCE_BINDING_INVALID" });
  let expectedContent = null;
  try { expectedContent = await buildCanonicalStructuredCandidateContent(bound.records); } catch { findings.push({ code: "STRUCTURED_CITATION_VERIFICATION_FAILED" }); }
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || generation?.sourceCandidateContentUsed !== false || generation?.content?.sourceCandidateContentUsed !== false || hash(generation?.changedFields || []) !== hash(["__fullReplacement__"]) || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "STRUCTURED_CONTENT_INVALID" });
  if ((generation?.content?.components || []).some((component) => !component.rawSmiles || !["substrate", "product"].includes(component.role))) findings.push({ code: "STRUCTURED_COMPONENT_GUESSED" });
  if ((generation?.content?.citationReports || []).some((report) => report.status !== "passed" || report.classification !== "correct")) findings.push({ code: "STRUCTURED_CITATION_VERIFICATION_FAILED" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "STRUCTURED_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_STRUCTURED_CRITICAL_VERIFIER_VERSION, generatorVersion: CANDIDATE_STRUCTURED_CRITICAL_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, findingId: finding?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: bound.sourceSpanIds.length ? (generation?.content?.citationReports || []).filter((item) => bound.sourceSpanIds.includes(item.sourceSpanId)).length / bound.sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
