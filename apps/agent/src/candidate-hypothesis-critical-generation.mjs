import crypto from "node:crypto";
import { buildResearchDrafts, verifyResearchDrafts } from "./research-draft-builder.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION = "candidate-critical-hypothesis-draft-generator-v1";
export const CANDIDATE_HYPOTHESIS_CRITICAL_VERIFIER_VERSION = "candidate-critical-hypothesis-draft-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const unique = (values) => [...new Set(values || [])].sort();

export function bindHypothesisEvidence(candidate, evidenceArtifact) {
  if (!evidenceArtifact?.id || evidenceArtifact.artifactType !== "evidence-draft" || evidenceArtifact.status !== "approved" || candidate?.currentVersion?.content?.evidenceDraftArtifactId !== evidenceArtifact.id) throw new Error("Hypothesis replacement requires the exact approved Evidence Draft");
  const sourceSpanIds = unique(candidate.currentVersion.sourceSpanIds || []);
  const evidenceSourceIds = unique(evidenceArtifact.sourceSpanIds || evidenceArtifact.content?.sourceSpanIds || []);
  if (!sourceSpanIds.length || hash(sourceSpanIds) !== hash(evidenceSourceIds)) throw new Error("Hypothesis Candidate Source lineage does not match approved Evidence");
  return { sourceSpanIds, evidenceSourceIds };
}

export function buildCanonicalHypothesisCandidateContent(runId, evidenceArtifact) {
  const draft = buildResearchDrafts({ runId, evidenceDraftArtifactId: evidenceArtifact.id, evidenceDraft: evidenceArtifact.content }).hypothesisDraft;
  return {
    ...draft,
    assertionStatus: "inferred",
    causalStatus: "not-established",
    falsifiers: ["A matched experiment that does not change the predicted outcome weakens this Hypothesis.", "Approved opposing Evidence that contradicts the proposed variable relationship weakens this Hypothesis."],
    sourceCitations: evidenceArtifact.content?.sourceCitations || [],
    sourceCandidateContentUsed: false
  };
}

export function buildCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact }) {
  if (!action?.id || action.route !== "regenerate" || candidate?.artifactType !== "hypothesis-draft" || candidate?.currentVersion?.id !== action.candidateVersionId || finding?.id !== action.findingId || finding?.classification !== "critically-flawed" || run?.id !== action.runId || brief?.id !== run.researchBriefId || Number(brief?.version) !== Number(run.researchBriefVersion)) throw new Error("Critical Hypothesis replacement binding is invalid");
  const { sourceSpanIds } = bindHypothesisEvidence(candidate, evidenceArtifact);
  const content = buildCanonicalHypothesisCandidateContent(run.id, evidenceArtifact);
  const descriptor = { generatorVersion: CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, discardedCandidateVersionId: candidate.currentVersion.id, discardedCandidateContentHash: candidate.currentVersion.contentHash, findingId: finding.id, findingHash: finding.findingHash, runId: run.id, runStateVersion: Number(run.stateVersion), researchBriefId: brief.id, researchBriefVersion: Number(brief.version), evidenceDraftArtifactId: evidenceArtifact.id, evidenceDraftArtifactVersion: Number(evidenceArtifact.version), evidenceDraftContentHash: hash(evidenceArtifact.content), sourceSpanIds, contentHash: hash(content), changedFields: ["__fullReplacement__"], sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyCriticalHypothesisDraftReplacement({ action, candidate, finding, run, brief, evidenceArtifact, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "HYPOTHESIS_GENERATION_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.discardedCandidateVersionId !== candidate?.currentVersion?.id || generation?.discardedCandidateContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== finding?.id || generation?.findingHash !== finding?.findingHash || generation?.runId !== run?.id || Number(generation?.runStateVersion) !== Number(run?.stateVersion) || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version) || generation?.evidenceDraftArtifactId !== evidenceArtifact?.id || Number(generation?.evidenceDraftArtifactVersion) !== Number(evidenceArtifact?.version) || generation?.evidenceDraftContentHash !== hash(evidenceArtifact?.content)) findings.push({ code: "HYPOTHESIS_GENERATION_BINDING_INVALID" });
  let sourceSpanIds = [];
  try { sourceSpanIds = bindHypothesisEvidence(candidate, evidenceArtifact).sourceSpanIds; } catch { findings.push({ code: "HYPOTHESIS_EVIDENCE_BINDING_INVALID" }); }
  if (hash(generation?.sourceSpanIds || []) !== hash(sourceSpanIds)) findings.push({ code: "HYPOTHESIS_EVIDENCE_BINDING_INVALID" });
  const expectedContent = buildCanonicalHypothesisCandidateContent(run?.id, evidenceArtifact || {});
  if (generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || generation?.sourceCandidateContentUsed !== false || generation?.content?.sourceCandidateContentUsed !== false || hash(generation?.changedFields || []) !== hash(["__fullReplacement__"]) || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "HYPOTHESIS_CONTENT_INVALID" });
  const reports = verifyResearchDrafts({ evidenceDraftArtifactId: evidenceArtifact?.id, hypothesisDraft: generation?.content || {}, structuredDraft: { evidenceDraftArtifactId: evidenceArtifact?.id, sourceSpanIds, reactionRecords: [], formalRecordWritten: false } });
  if (reports.hypothesisReport.status !== "passed" || generation?.content?.assertionStatus !== "inferred" || generation?.content?.causalStatus !== "not-established" || Number(generation?.content?.confidence) > 0.4 || !Array.isArray(generation?.content?.falsifiers) || generation.content.falsifiers.length < 2 || generation?.content?.formalRecordWritten !== false) findings.push({ code: "HYPOTHESIS_CAUSAL_BOUNDARY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "HYPOTHESIS_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_HYPOTHESIS_CRITICAL_VERIFIER_VERSION, generatorVersion: CANDIDATE_HYPOTHESIS_CRITICAL_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, findingId: finding?.id, evidenceDraftArtifactId: evidenceArtifact?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: sourceSpanIds.length ? unique(generation?.content?.sourceSpanIds || []).filter((id) => sourceSpanIds.includes(id)).length / sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
