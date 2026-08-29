import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION = "candidate-critical-evidence-draft-generator-v1";
export const CANDIDATE_EVIDENCE_CRITICAL_VERIFIER_VERSION = "candidate-critical-evidence-draft-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();

function bindSourceRecords(candidate, sourceRecords) {
  const sourceSpanIds = unique(candidate?.currentVersion?.sourceSpanIds || []);
  const recordsById = new Map(sourceRecords.map((record) => [record.sourceSpanId, record]));
  if (!sourceSpanIds.length || recordsById.size !== sourceRecords.length || sourceSpanIds.length !== recordsById.size || sourceSpanIds.some((sourceSpanId) => !recordsById.has(sourceSpanId))) throw new Error("Critical Evidence Draft requires the exact Candidate Source set");
  const records = sourceSpanIds.map((sourceSpanId) => recordsById.get(sourceSpanId));
  if (records.some((record) => !record.quote || !record.textContent?.includes(record.quote))) throw new Error("Critical Evidence Draft requires exact verified Source quotes");
  return { sourceSpanIds, records };
}

function buildEvidenceContent(brief, records) {
  return {
    title: `Source-grounded replacement for ${brief.title}`,
    summary: `${records.length} exact reported Source citation${records.length === 1 ? "" : "s"} retained; no inferred conclusion was added.`,
    limitations: ["This replacement asserts only the exact quoted text and does not infer missing chemistry."],
    sourceCitations: records.map((record) => ({
      sourceSpanId: record.sourceSpanId,
      documentId: record.documentId,
      documentTitle: record.documentTitle,
      pageNumber: Number(record.pageNumber),
      assertionStatus: "reported",
      quote: record.quote
    })),
    sourceCandidateContentUsed: false
  };
}

export function buildCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords = [] }) {
  if (!action?.id || action.route !== "regenerate" || action.candidateVersionId !== candidate?.currentVersion?.id || action.findingId !== finding?.id || finding?.classification !== "critically-flawed" || candidate?.artifactType !== "evidence-draft" || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief?.version) !== Number(run.researchBriefVersion) || !sourceRecords.length) throw new Error("Critical Evidence Draft replacement binding is invalid");
  const { sourceSpanIds, records } = bindSourceRecords(candidate, sourceRecords);
  const content = buildEvidenceContent(brief, records);
  const descriptor = { generatorVersion: CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, discardedCandidateVersionId: candidate.currentVersion.id, discardedCandidateContentHash: candidate.currentVersion.contentHash, findingId: finding.id, findingHash: finding.findingHash, runId: run.id, runStateVersion: Number(run.stateVersion), researchBriefId: brief.id, researchBriefVersion: Number(brief.version), sourceSpanIds, sourceRecordHashes: records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) })), contentHash: hash(content), changedFields: ["__fullReplacement__"], sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyCriticalEvidenceDraftReplacement({ action, candidate, finding, run, brief, sourceRecords = [], generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "EVIDENCE_GENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.discardedCandidateVersionId !== candidate?.currentVersion?.id || generation?.discardedCandidateContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== finding?.id || generation?.findingHash !== finding?.findingHash || generation?.runId !== run?.id || Number(generation?.runStateVersion) !== Number(run?.stateVersion) || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version)) findings.push({ code: "EVIDENCE_GENERATION_BINDING_INVALID" });
  let bound = { sourceSpanIds: [], records: [] };
  try {
    bound = bindSourceRecords(candidate, sourceRecords);
  } catch {
    findings.push({ code: "EVIDENCE_SOURCE_BINDING_INVALID" });
  }
  const expectedRecordHashes = bound.records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) }));
  if (hash(generation?.sourceSpanIds || []) !== hash(bound.sourceSpanIds) || hash(generation?.sourceRecordHashes || []) !== hash(expectedRecordHashes)) findings.push({ code: "EVIDENCE_SOURCE_BINDING_INVALID" });
  const expectedContent = buildEvidenceContent(brief, bound.records);
  if (generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || generation?.sourceCandidateContentUsed !== false || generation?.content?.sourceCandidateContentUsed !== false || hash(generation?.changedFields || []) !== hash(["__fullReplacement__"]) || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "EVIDENCE_FLAWED_CONTENT_REUSED" });
  const records = new Map(bound.records.map((record) => [record.sourceSpanId, record]));
  const citations = generation?.content?.sourceCitations || [];
  if (citations.length !== records.size || citations.some((citation) => citation.assertionStatus !== "reported" || !records.has(citation.sourceSpanId) || citation.quote !== records.get(citation.sourceSpanId).quote || !records.get(citation.sourceSpanId).textContent.includes(citation.quote))) findings.push({ code: "EVIDENCE_CITATION_NOT_EXACT" });
  if (generation?.content?.summary?.includes("inferred") && !generation.content.summary.includes("no inferred")) findings.push({ code: "EVIDENCE_INFERENCE_DRIFT" });
  if (!Array.isArray(generation?.content?.limitations) || !generation.content.limitations.length) findings.push({ code: "EVIDENCE_LIMITATIONS_REQUIRED" });
  const dlp = scanForSensitiveData(generation?.content || {});
  if (!dlp.safe) findings.push({ code: "EVIDENCE_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_EVIDENCE_CRITICAL_VERIFIER_VERSION, generatorVersion: CANDIDATE_EVIDENCE_CRITICAL_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, findingId: finding?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: records.size ? citations.filter((citation) => records.has(citation.sourceSpanId)).length / records.size : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
