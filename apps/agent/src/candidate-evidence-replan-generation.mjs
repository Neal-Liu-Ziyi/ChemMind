import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION = "candidate-replan-evidence-draft-generator-v1";
export const CANDIDATE_EVIDENCE_REPLAN_VERIFIER_VERSION = "candidate-replan-evidence-draft-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();

function bindSources(candidate, sourceRecords) {
  const sourceSpanIds = unique(candidate?.currentVersion?.sourceSpanIds || []);
  const recordsById = new Map(sourceRecords.map((record) => [record.sourceSpanId, record]));
  if (!sourceSpanIds.length || recordsById.size !== sourceRecords.length || sourceSpanIds.length !== recordsById.size || sourceSpanIds.some((id) => !recordsById.has(id))) throw new Error("Evidence Replan requires the exact Candidate Source set");
  const records = sourceSpanIds.map((id) => recordsById.get(id));
  if (records.some((record) => !record.quote || !record.textContent?.includes(record.quote))) throw new Error("Evidence Replan requires exact verified Source quotes");
  return { sourceSpanIds, records };
}

function replacementContent(brief, records) {
  return {
    title: `Replanned source-grounded evidence for ${brief.title}`,
    summary: `${records.length} exact reported Source citation${records.length === 1 ? "" : "s"} retained; no unsupported or inferred conclusion was added.`,
    limitations: ["Only exact quoted source text is retained; missing chemistry remains unknown.", "This replacement remains a Draft until researcher review."],
    sourceCitations: records.map((record) => ({ sourceSpanId: record.sourceSpanId, documentId: record.documentId, documentTitle: record.documentTitle, pageNumber: Number(record.pageNumber), assertionStatus: "reported", quote: record.quote }))
  };
}

export function buildEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords = [] }) {
  if (!action?.id || action.route !== "replan" || action.status !== "waiting-for-adapter" || candidate?.artifactType !== "evidence-draft" || candidate?.currentVersion?.id !== action.candidateVersionId || replanReturn?.actionId !== action.id || replanReturn?.findingId !== action.findingId || replanReturn?.decision?.decision !== "approved" || replanReturn?.plan?.artifactType !== "evidence-draft" || replanReturn?.researchBriefId !== brief?.id || Number(replanReturn?.researchBriefVersion) !== Number(brief?.version)) throw new Error("Evidence Replan replacement binding is invalid");
  const { sourceSpanIds, records } = bindSources(candidate, sourceRecords);
  const content = replacementContent(brief, records);
  const changedFields = ["title", "summary", "limitations", "sourceCitations"].filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Evidence Replan replacement produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, replanReturnId: replanReturn.id, replanReturnHash: replanReturn.returnHash, replanDecisionId: replanReturn.decision.id, replanDecisionHash: replanReturn.decision.decisionHash, planHash: replanReturn.planHash, researchBriefId: brief.id, researchBriefVersion: Number(brief.version), sourceSpanIds, sourceRecordHashes: records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) })), contentHash: hash(content), changedFields, sourceCandidateNarrativeUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyEvidenceDraftReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords = [], generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "EVIDENCE_REPLAN_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.replanReturnId !== replanReturn?.id || generation?.replanReturnHash !== replanReturn?.returnHash || generation?.replanDecisionId !== replanReturn?.decision?.id || generation?.replanDecisionHash !== replanReturn?.decision?.decisionHash || generation?.planHash !== replanReturn?.planHash || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version)) findings.push({ code: "EVIDENCE_REPLAN_BINDING_INVALID" });
  let bound = { sourceSpanIds: [], records: [] };
  try { bound = bindSources(candidate, sourceRecords); } catch { findings.push({ code: "EVIDENCE_REPLAN_SOURCE_INVALID" }); }
  const expectedHashes = bound.records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) }));
  if (hash(generation?.sourceSpanIds || []) !== hash(bound.sourceSpanIds) || hash(generation?.sourceRecordHashes || []) !== hash(expectedHashes)) findings.push({ code: "EVIDENCE_REPLAN_SOURCE_INVALID" });
  const expectedContent = replacementContent(brief, bound.records);
  const expectedChangedFields = ["title", "summary", "limitations", "sourceCitations"].filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field]));
  if (generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateNarrativeUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "EVIDENCE_REPLAN_CONTENT_INVALID" });
  const citations = generation?.content?.sourceCitations || [];
  const records = new Map(bound.records.map((record) => [record.sourceSpanId, record]));
  if (citations.length !== records.size || citations.some((citation) => citation.assertionStatus !== "reported" || citation.quote !== records.get(citation.sourceSpanId)?.quote || !records.get(citation.sourceSpanId)?.textContent.includes(citation.quote))) findings.push({ code: "EVIDENCE_REPLAN_CITATION_INVALID" });
  if (!Array.isArray(generation?.content?.limitations) || generation.content.limitations.length < 2) findings.push({ code: "EVIDENCE_REPLAN_LIMITATIONS_REQUIRED" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "EVIDENCE_REPLAN_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_EVIDENCE_REPLAN_VERIFIER_VERSION, generatorVersion: CANDIDATE_EVIDENCE_REPLAN_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, replanReturnId: replanReturn?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: records.size ? citations.filter((citation) => records.has(citation.sourceSpanId)).length / records.size : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
