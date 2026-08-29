import crypto from "node:crypto";
import { bindHypothesisEvidence, buildCanonicalHypothesisCandidateContent } from "./candidate-hypothesis-critical-generation.mjs";
import { verifyResearchDrafts } from "./research-draft-builder.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION = "candidate-replan-hypothesis-draft-generator-v1";
export const CANDIDATE_HYPOTHESIS_REPLAN_VERIFIER_VERSION = "candidate-replan-hypothesis-draft-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const OUTPUT_FIELDS = ["draftVersion", "runId", "title", "statement", "status", "confidence", "evidenceDraftArtifactId", "evidenceLinks", "opposingEvidenceLinks", "sourceSpanIds", "variables", "limitations", "formalRecordWritten", "assertionStatus", "causalStatus", "falsifiers", "sourceCitations", "sourceCandidateContentUsed"];

export function buildHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact }) {
  if (!action?.id || action.route !== "replan" || action.status !== "waiting-for-adapter" || candidate?.artifactType !== "hypothesis-draft" || candidate?.currentVersion?.id !== action.candidateVersionId || replanReturn?.actionId !== action.id || replanReturn?.findingId !== action.findingId || replanReturn?.decision?.decision !== "approved" || replanReturn?.plan?.artifactType !== "hypothesis-draft" || replanReturn?.researchBriefId !== brief?.id || Number(replanReturn?.researchBriefVersion) !== Number(brief?.version) || replanReturn?.runId !== run?.id) throw new Error("Hypothesis Replan replacement binding is invalid");
  const { sourceSpanIds } = bindHypothesisEvidence(candidate, evidenceArtifact);
  const content = buildCanonicalHypothesisCandidateContent(run.id, evidenceArtifact);
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Hypothesis Replan replacement produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, replanReturnId: replanReturn.id, replanReturnHash: replanReturn.returnHash, replanDecisionId: replanReturn.decision.id, replanDecisionHash: replanReturn.decision.decisionHash, planHash: replanReturn.planHash, runId: run.id, researchBriefId: brief.id, researchBriefVersion: Number(brief.version), evidenceDraftArtifactId: evidenceArtifact.id, evidenceDraftArtifactVersion: Number(evidenceArtifact.version), evidenceDraftContentHash: hash(evidenceArtifact.content), sourceSpanIds, contentHash: hash(content), changedFields, sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyHypothesisDraftReplanReplacement({ action, candidate, replanReturn, run, brief, evidenceArtifact, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "HYPOTHESIS_REPLAN_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.replanReturnId !== replanReturn?.id || generation?.replanReturnHash !== replanReturn?.returnHash || generation?.replanDecisionId !== replanReturn?.decision?.id || generation?.replanDecisionHash !== replanReturn?.decision?.decisionHash || generation?.planHash !== replanReturn?.planHash || generation?.runId !== run?.id || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version) || generation?.evidenceDraftArtifactId !== evidenceArtifact?.id || Number(generation?.evidenceDraftArtifactVersion) !== Number(evidenceArtifact?.version) || generation?.evidenceDraftContentHash !== hash(evidenceArtifact?.content)) findings.push({ code: "HYPOTHESIS_REPLAN_BINDING_INVALID" });
  let sourceSpanIds = [];
  try { sourceSpanIds = bindHypothesisEvidence(candidate, evidenceArtifact).sourceSpanIds; } catch { findings.push({ code: "HYPOTHESIS_REPLAN_EVIDENCE_INVALID" }); }
  if (hash(generation?.sourceSpanIds || []) !== hash(sourceSpanIds)) findings.push({ code: "HYPOTHESIS_REPLAN_EVIDENCE_INVALID" });
  const expectedContent = buildCanonicalHypothesisCandidateContent(run?.id, evidenceArtifact || {});
  const expectedChangedFields = OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field]));
  if (generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "HYPOTHESIS_REPLAN_CONTENT_INVALID" });
  const reports = verifyResearchDrafts({ evidenceDraftArtifactId: evidenceArtifact?.id, hypothesisDraft: generation?.content || {}, structuredDraft: { evidenceDraftArtifactId: evidenceArtifact?.id, sourceSpanIds, reactionRecords: [], formalRecordWritten: false } });
  if (reports.hypothesisReport.status !== "passed" || generation?.content?.assertionStatus !== "inferred" || generation?.content?.causalStatus !== "not-established" || Number(generation?.content?.confidence) > 0.4 || !Array.isArray(generation?.content?.falsifiers) || generation.content.falsifiers.length < 2 || generation?.content?.formalRecordWritten !== false) findings.push({ code: "HYPOTHESIS_REPLAN_CAUSAL_BOUNDARY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "HYPOTHESIS_REPLAN_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_HYPOTHESIS_REPLAN_VERIFIER_VERSION, generatorVersion: CANDIDATE_HYPOTHESIS_REPLAN_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, replanReturnId: replanReturn?.id, evidenceDraftArtifactId: evidenceArtifact?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: sourceSpanIds.length ? (generation?.content?.sourceSpanIds || []).filter((id) => sourceSpanIds.includes(id)).length / sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
