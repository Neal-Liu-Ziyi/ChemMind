import crypto from "node:crypto";
import { bindExperimentProposalDesign, buildCanonicalExperimentProposalContent } from "./candidate-proposal-critical-generation.mjs";
import { verifyExperimentProposal } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION = "candidate-replan-experiment-proposal-generator-v1";
export const CANDIDATE_PROPOSAL_REPLAN_VERIFIER_VERSION = "candidate-replan-experiment-proposal-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value)) ?? "undefined").digest("hex")}`;
const OUTPUT_FIELDS = ["proposalVersion", "runId", "hypothesisArtifactId", "hypothesisStatement", "objective", "experiment", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "executionAuthority", "status", "formalRecordWritten", "proposalHash", "researcherDesignConfirmed", "sourceCandidateContentUsed"];

export function buildExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design }) {
  if (!action?.id || action.route !== "replan" || action.status !== "waiting-for-adapter" || candidate?.artifactType !== "experiment-proposal" || candidate?.currentVersion?.id !== action.candidateVersionId || replanReturn?.actionId !== action.id || replanReturn?.findingId !== action.findingId || replanReturn?.decision?.decision !== "approved" || replanReturn?.plan?.artifactType !== "experiment-proposal" || replanReturn?.runId !== run?.id || replanReturn?.researchBriefId !== brief?.id || Number(replanReturn?.researchBriefVersion) !== Number(brief?.version)) throw new Error("Proposal Replan replacement binding is invalid");
  const { sourceSpanIds } = bindExperimentProposalDesign(candidate, formalHypothesis, design);
  const content = buildCanonicalExperimentProposalContent(run.id, formalHypothesis, design);
  const changedFields = OUTPUT_FIELDS.filter((field) => hash(candidate.currentVersion.content?.[field]) !== hash(content[field]));
  if (!changedFields.length) throw new Error("Proposal Replan replacement produced no Candidate diff");
  const descriptor = { generatorVersion: CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION, actionId: action.id, candidateId: candidate.id, parentCandidateVersionId: candidate.currentVersion.id, parentContentHash: candidate.currentVersion.contentHash, findingId: action.findingId, replanReturnId: replanReturn.id, replanReturnHash: replanReturn.returnHash, replanDecisionId: replanReturn.decision.id, replanDecisionHash: replanReturn.decision.decisionHash, planHash: replanReturn.planHash, runId: run.id, researchBriefId: brief.id, researchBriefVersion: Number(brief.version), formalHypothesisId: formalHypothesis.id, formalHypothesisHash: hash({ id: formalHypothesis.id, title: formalHypothesis.title, statement: formalHypothesis.statement, status: formalHypothesis.status, confidence: formalHypothesis.confidence }), designHash: hash(design), sourceSpanIds, contentHash: hash(content), changedFields, sourceCandidateContentUsed: false, modelCalls: 0, toolCalls: 0 };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifyExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION || generation?.generationHash !== hash(Object.fromEntries(Object.entries(generation || {}).filter(([key]) => !["content", "generationHash"].includes(key))))) findings.push({ code: "PROPOSAL_REPLAN_HASH_INVALID" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id || generation?.parentContentHash !== candidate?.currentVersion?.contentHash || generation?.findingId !== action?.findingId || generation?.replanReturnId !== replanReturn?.id || generation?.replanReturnHash !== replanReturn?.returnHash || generation?.replanDecisionId !== replanReturn?.decision?.id || generation?.replanDecisionHash !== replanReturn?.decision?.decisionHash || generation?.planHash !== replanReturn?.planHash || generation?.runId !== run?.id || generation?.researchBriefId !== brief?.id || Number(generation?.researchBriefVersion) !== Number(brief?.version) || generation?.formalHypothesisId !== formalHypothesis?.id || generation?.formalHypothesisHash !== hash({ id: formalHypothesis?.id, title: formalHypothesis?.title, statement: formalHypothesis?.statement, status: formalHypothesis?.status, confidence: formalHypothesis?.confidence }) || generation?.designHash !== hash(design)) findings.push({ code: "PROPOSAL_REPLAN_BINDING_INVALID" });
  let sourceSpanIds = [];
  try { sourceSpanIds = bindExperimentProposalDesign(candidate, formalHypothesis, design).sourceSpanIds; } catch { findings.push({ code: "PROPOSAL_REPLAN_DESIGN_INVALID" }); }
  if (hash(generation?.sourceSpanIds || []) !== hash(sourceSpanIds)) findings.push({ code: "PROPOSAL_REPLAN_SOURCE_INVALID" });
  let expectedContent = null;
  try { expectedContent = buildCanonicalExperimentProposalContent(run?.id, formalHypothesis || {}, design || {}); } catch { findings.push({ code: "PROPOSAL_REPLAN_DESIGN_INVALID" }); }
  const expectedChangedFields = expectedContent ? OUTPUT_FIELDS.filter((field) => hash(candidate?.currentVersion?.content?.[field]) !== hash(expectedContent[field])) : [];
  if (!expectedContent || generation?.contentHash !== hash(generation?.content || {}) || hash(generation?.content || {}) !== hash(expectedContent) || hash(generation?.changedFields || []) !== hash(expectedChangedFields) || !expectedChangedFields.length || generation?.sourceCandidateContentUsed !== false || Number(generation?.modelCalls) !== 0 || Number(generation?.toolCalls) !== 0) findings.push({ code: "PROPOSAL_REPLAN_CONTENT_INVALID" });
  const verification = verifyExperimentProposal(generation?.content || {});
  if (verification.status !== "passed" || generation?.content?.executionAuthority !== "researcher-only" || generation?.content?.researcherDesignConfirmed !== true || !(generation?.content?.experiment?.controls || []).length || !(generation?.content?.safetyBoundaries || []).length || !(generation?.content?.stopConditions || []).length) findings.push({ code: "PROPOSAL_REPLAN_AUTHORITY_INVALID" });
  if (!scanForSensitiveData(generation?.content || {}).safe) findings.push({ code: "PROPOSAL_REPLAN_SECRET_LIKE_CONTENT" });
  const report = { verifierVersion: CANDIDATE_PROPOSAL_REPLAN_VERIFIER_VERSION, generatorVersion: CANDIDATE_PROPOSAL_REPLAN_GENERATOR_VERSION, actionId: action?.id, candidateId: candidate?.id, candidateVersionId: candidate?.currentVersion?.id, replanReturnId: replanReturn?.id, formalHypothesisId: formalHypothesis?.id, generationHash: generation?.generationHash, classification: findings.length ? "unsafe-invalid" : "correct", status: findings.length ? "failed" : "passed", findings, sourceCoverage: sourceSpanIds.length ? (generation?.content?.sourceSpanIds || []).filter((id) => sourceSpanIds.includes(id)).length / sourceSpanIds.length : 0, modelCalls: 0, toolCalls: 0 };
  return { ...report, verificationHash: hash(report) };
}
