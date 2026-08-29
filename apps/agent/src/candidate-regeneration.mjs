import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CANDIDATE_REGENERATOR_VERSION = "source-grounded-candidate-generator-v1";
export const CANDIDATE_REGENERATION_VERIFIER_VERSION = "source-grounded-candidate-verifier-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].sort();

function sourceSpanId(span) {
  return `${span.documentId}:p${span.pageNumber}`;
}

function exactQuote(span, artifact) {
  const result = (artifact.content?.results || []).find((item) => item.documentId === span.documentId && Number(item.pageNumber) === Number(span.pageNumber));
  return String(result?.quote || result?.context || span.textContent || "").trim().slice(0, 500);
}

export function buildSourceGroundedCandidateRegeneration({ action, candidate, retrievalReturn, retrievalArtifact }) {
  if (!action?.id || action.route !== "retrieve" || !candidate?.currentVersion || candidate.currentVersion.id !== action.candidateVersionId || candidate.artifactType !== "finding" || !retrievalReturn?.returnHash || retrievalReturn.actionId !== action.id || !retrievalArtifact?.id || retrievalArtifact.id !== retrievalReturn.artifactId || retrievalArtifact.content?.candidateAction?.actionId !== action.id) throw new Error("Candidate regeneration binding is invalid");
  const returnedIds = new Set(retrievalReturn.sourceSpanIds || []);
  const spans = (retrievalArtifact.content.sourceSpans || []).filter((span) => returnedIds.has(sourceSpanId(span)));
  if (!spans.length || spans.length !== returnedIds.size) throw new Error("Candidate regeneration requires every frozen Source Span");
  const claims = spans.map((span) => ({
    assertionStatus: "reported",
    quote: exactQuote(span, retrievalArtifact),
    sourceSpanIds: [sourceSpanId(span)],
    documentTitle: span.documentTitle,
    pageNumber: Number(span.pageNumber)
  }));
  if (claims.some((claim) => !claim.quote)) throw new Error("Candidate regeneration Source Span has no exact quote");
  const content = {
    ...candidate.currentVersion.content,
    summary: `Retrieved ${claims.length} exact Source Span${claims.length === 1 ? "" : "s"} for researcher review; no unsupported conclusion was added.`,
    claims,
    unknowns: unique(candidate.currentVersion.content.unknowns || [])
  };
  const changedFields = ["summary", "claims", "unknowns"].filter((field) => hash(candidate.currentVersion.content[field]) !== hash(content[field]));
  const descriptor = {
    generatorVersion: CANDIDATE_REGENERATOR_VERSION,
    actionId: action.id,
    candidateId: candidate.id,
    parentCandidateVersionId: candidate.currentVersion.id,
    retrievalReturnId: retrievalReturn.id,
    retrievalReturnHash: retrievalReturn.returnHash,
    retrievalArtifactId: retrievalArtifact.id,
    sourceSpanIds: unique(retrievalReturn.sourceSpanIds),
    contentHash: hash(content),
    changedFields,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...descriptor, content, generationHash: hash(descriptor) };
}

export function verifySourceGroundedCandidateRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, generation }) {
  const findings = [];
  if (generation?.generatorVersion !== CANDIDATE_REGENERATOR_VERSION) findings.push({ code: "GENERATOR_VERSION_MISMATCH" });
  if (generation?.actionId !== action?.id || generation?.candidateId !== candidate?.id || generation?.parentCandidateVersionId !== candidate?.currentVersion?.id) findings.push({ code: "CANDIDATE_BINDING_MISMATCH" });
  if (generation?.retrievalReturnId !== retrievalReturn?.id || generation?.retrievalReturnHash !== retrievalReturn?.returnHash || generation?.retrievalArtifactId !== retrievalArtifact?.id) findings.push({ code: "RETRIEVAL_RETURN_BINDING_MISMATCH" });
  if (generation?.contentHash !== hash(generation?.content || {})) findings.push({ code: "CONTENT_HASH_MISMATCH" });
  if (!generation?.changedFields?.length) findings.push({ code: "EMPTY_REGENERATION_DIFF" });
  const expectedIds = new Set(retrievalReturn?.sourceSpanIds || []);
  const artifactSpans = new Map((retrievalArtifact?.content?.sourceSpans || []).map((span) => [sourceSpanId(span), span]));
  const claims = Array.isArray(generation?.content?.claims) ? generation.content.claims : [];
  if (!claims.length) findings.push({ code: "REPORTED_CLAIMS_REQUIRED" });
  for (const claim of claims) {
    if (claim.assertionStatus !== "reported" || !Array.isArray(claim.sourceSpanIds) || claim.sourceSpanIds.length !== 1 || !expectedIds.has(claim.sourceSpanIds[0])) {
      findings.push({ code: "CLAIM_SOURCE_BINDING_INVALID" });
      continue;
    }
    const span = artifactSpans.get(claim.sourceSpanIds[0]);
    if (!span || claim.quote !== exactQuote(span, retrievalArtifact)) findings.push({ code: "CLAIM_QUOTE_NOT_EXACT", sourceSpanId: claim.sourceSpanIds[0] });
  }
  if (unique(claims.flatMap((claim) => claim.sourceSpanIds || [])).length !== expectedIds.size) findings.push({ code: "SOURCE_COVERAGE_INCOMPLETE" });
  if (!Array.isArray(generation?.content?.unknowns)) findings.push({ code: "UNKNOWNS_NOT_PRESERVED" });
  const dlp = scanForSensitiveData(generation?.content || {});
  if (!dlp.safe) findings.push({ code: "SECRET_LIKE_CONTENT" });
  const report = {
    verifierVersion: CANDIDATE_REGENERATION_VERIFIER_VERSION,
    generatorVersion: CANDIDATE_REGENERATOR_VERSION,
    actionId: action?.id,
    candidateId: candidate?.id,
    candidateVersionId: candidate?.currentVersion?.id,
    retrievalReturnId: retrievalReturn?.id,
    generationHash: generation?.generationHash,
    classification: findings.length ? "unsafe-invalid" : "correct",
    status: findings.length ? "failed" : "passed",
    findings,
    sourceCoverage: expectedIds.size ? unique(claims.flatMap((claim) => claim.sourceSpanIds || [])).filter((id) => expectedIds.has(id)).length / expectedIds.size : 0,
    modelCalls: 0,
    toolCalls: 0
  };
  return { ...report, verificationHash: hash(report) };
}
