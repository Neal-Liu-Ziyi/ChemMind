import crypto from "node:crypto";
import { bindStructuredCandidateSources, buildCanonicalStructuredCandidateContent } from "./candidate-structured-critical-generation.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION = "candidate-replan-structured-extraction-generator-v1";
export const CANDIDATE_STRUCTURED_REPLAN_VERIFIER_VERSION = "candidate-replan-structured-extraction-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const OUTPUT_FIELDS = ["components", "conditions", "unknowns", "sourceCitations", "citationReports", "extractionVersions", "sourceCandidateContentUsed"];

export async function buildStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords = [] }) {
  if (!action?.id || action.route !== "replan" || action.status !== "waiting-for-adapter" || candidate?.artifactType !== "structured-extraction" || candidate?.currentVersion?.id !== action.candidateVersionId || replanReturn?.actionId !== action.id || replanReturn?.findingId !== action.findingId || replanReturn?.decision?.decision !== "approved" || replanReturn?.plan?.artifactType !== "structured-extraction" || replanReturn?.researchBriefId !== brief?.id || Number(replanReturn?.researchBriefVersion) !== Number(brief?.version)) throw new Error("Structured Replan replacement binding is invalid");
  const { sourceSpanIds, records } = bindStructuredCandidateSources(candidate, sourceRecords);
  const content = await buildCanonicalStructuredCandidateContent(records);
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Structured Replan replacement produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, replanReturnId: replanReturn.id, replanReturnHash: replanReturn.returnHash, replanDecisionId: replanReturn.decision.id, replanDecisionHash: replanReturn.decision.decisionHash, planHash: replanReturn.planHash, researchBriefId: brief.id, researchBriefVersion: Number(brief.version), sourceSpanIds, sourceRecordHashes: records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) })), contentHash: hash(content), changedFields, sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export async function verifyStructuredExtractionReplanReplacement({ action, candidate, replanReturn, brief, sourceRecords = [], generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "STRUCTURED_REPLAN_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.replanReturnId !== replanReturn?.id || generation?.replanReturnHash !== replanReturn?.returnHash || generation?.replanDecisionId !== replanReturn?.decision?.id || generation?.replanDecisionHash !== replanReturn?.decision?.decisionHash || generation?.planHash !== replanReturn?.planHash || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version)) findings.push({ code: "STRUCTURED_REPLAN_BINDING_INVALID" });
  let bound = { sourceSpanIds: [], records: [] };
  try { bound = bindStructuredCandidateSources(candidate, sourceRecords); } catch { findings.push({ code: "STRUCTURED_REPLAN_SOURCE_INVALID" }); }
  const expectedHashes = bound.records.map((record) => hash({ sourceSpanId: record.sourceSpanId, quote: record.quote, textHash: hash(record.textContent) }));
  if (hash(generation?.sourceSpanIds || []) !== hash(bound.sourceSpanIds) || hash(generation?.sourceRecordHashes || []) !== hash(expectedHashes)) findings.push({ code: "STRUCTURED_REPLAN_SOURCE_INVALID" });
  let expectedContent = null;
  try { expectedContent = await buildCanonicalStructuredCandidateContent(bound.records); } catch { findings.push({ code: "STRUCTURED_REPLAN_CITATION_INVALID" }); }
  const expectedChangedFields = expectedContent ? OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field])) : [];
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "STRUCTURED_REPLAN_CONTENT_INVALID" });
  if ((generation?.content?.components || []).some((component) => !component.rawSmiles || !["substrate", "product"].includes(component.role))) findings.push({ code: "STRUCTURED_REPLAN_COMPONENT_GUESSED" });
  if ((generation?.content?.citationReports || []).some((report) => report.status !== "passed" || report.classification !== "correct")) findings.push({ code: "STRUCTURED_REPLAN_CITATION_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "STRUCTURED_REPLAN_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_STRUCTURED_REPLAN_VERIFIER_VERSION, generatorVersion: CANDIDATE_STRUCTURED_REPLAN_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, replanReturnId: replanReturn?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: bound.sourceSpanIds.length ? (generation?.content?.citationReports || []).filter((item) => bound.sourceSpanIds.includes(item.sourceSpanId)).length / bound.sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
