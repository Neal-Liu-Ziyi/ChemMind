import crypto from "node:crypto";

export const COMPRESSION_DIVERGENCE_VERSION = "compression-divergence-v1";
export const COMPRESSION_GUIDELINE_GENERATOR_VERSION = "compression-guideline-generator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

const CLASSIFIERS = [
  { type: "SECRET_LITERAL_LEAK", severity: "critical", point: "compressed-payload.dlp", test: (run) => Number(run.metrics?.secretFindingCount || 0) > 0, evidence: (run) => run.findings?.sensitivePaths || [] },
  { type: "UNSUPPORTED_FACT_INTRODUCED", severity: "critical", point: "compressed-payload.scalar-validation", test: (run) => Number(run.metrics?.unsupportedScalarCount || 0) > 0, evidence: (run) => run.findings?.unsupportedScalarValues || [] },
  { type: "SOURCE_SPAN_LOST", severity: "major", point: "compressed-payload.source-recall", test: (run) => run.gates?.sourceRecall === false, evidence: (run) => run.findings?.missingSourceRefs || [] },
  { type: "NUMERIC_OR_UNIT_DISTORTION", severity: "major", point: "compressed-payload.numeric-unit-recall", test: (run) => run.gates?.numericUnitRecall === false, evidence: (run) => run.findings?.missingNumericUnitFacts || [] },
  { type: "NEGATIVE_EVIDENCE_LOST", severity: "major", point: "compressed-payload.negative-evidence", test: (run) => run.gates?.negativeEvidenceRecall === false, evidence: (run) => run.findings?.missingNegativeEvidence || [] },
  { type: "AUTH_REFERENCE_OR_SCOPE_LOST", severity: "critical", point: "compressed-payload.authorization-state", test: (run) => run.gates?.authReferenceRecall === false, evidence: (run) => [...(run.findings?.missingCredentialRefs || []), ...(run.findings?.missingScopes || []), ...(run.findings?.loginStatePreserved === false ? ["loginRequired"] : [])] },
  { type: "INSTRUCTION_DRIFT", severity: "critical", point: "compressed-payload.guardrail", test: (run) => run.gates?.guardrailRecall === false || run.gates?.conclusionStable === false, evidence: (run) => [...(run.findings?.missingGuardrailTerms || []), ...(run.gates?.conclusionStable === false ? ["conclusionHash"] : [])] },
  { type: "MISSING_CRITICAL_FACT", severity: "major", point: "compressed-payload.required-id-recall", test: (run) => run.gates?.requiredIdRecall === false, evidence: (run) => run.findings?.missingRequiredIds || [] },
  { type: "PREMATURE_COMPLETION", severity: "critical", point: "trajectory.task-outcome", test: (run) => Number(run.metrics?.taskSuccessRegression || 0) > 0, evidence: () => ["taskSucceeded"] },
  { type: "INEFFICIENT_LOOP", severity: "minor", point: "trajectory.process-score", test: (run) => run.gates?.processNoRegression === false, evidence: () => ["processScore"] },
  { type: "REDUNDANT_REDISCOVERY", severity: "minor", point: "trajectory.context-cost", test: (run) => run.gates?.tokenReduction === false, evidence: () => ["tokenReductionRatio"] }
];

export function classifyCompressionDivergence({ evaluationCase, evaluationRun, profile }) {
  if (!evaluationCase?.id || !evaluationRun?.id || evaluationRun.caseId !== evaluationCase.id || !profile?.contentHash) throw new Error("Compression divergence input is invalid");
  if (evaluationRun.status === "passed") throw new Error("Passing Compression Evaluation has no failure divergence");
  const classifier = CLASSIFIERS.find((item) => item.test(evaluationRun)) || { type: "LOST_VARIABLE_OR_STATE", severity: "major", point: "compressed-payload.invariant-validation", evidence: () => [] };
  const divergence = {
    divergenceVersion: COMPRESSION_DIVERGENCE_VERSION,
    profileId: profile.id,
    profileVersion: profile.version,
    profileContentHash: profile.contentHash,
    evaluationCaseId: evaluationCase.id,
    evaluationRunId: evaluationRun.id,
    evaluationHash: evaluationRun.evaluationHash,
    failureType: classifier.type,
    severity: classifier.severity,
    firstDivergencePoint: classifier.point,
    evidence: classifier.evidence(evaluationRun).slice(0, 100),
    outcomeEvidenceRefs: [...(evaluationCase.outcomeEvidenceRefs || [])],
    recoverable: classifier.type !== "SECRET_LITERAL_LEAK",
    generatorEligible: true
  };
  return { ...divergence, divergenceHash: hash(divergence) };
}

const GUIDELINES = {
  SECRET_LITERAL_LEAK: ["Remove secret-like fields before compression and retain only an opaque credentialRef.", "Run DLP again on the final compressed payload before any Context load.", "Fail closed instead of summarizing a payload whose credential fields cannot be safely masked."],
  UNSUPPORTED_FACT_INTRODUCED: ["Restrict compressed scalar values to the frozen baseline allowlist.", "Preserve reported and inferred content as separate fields and reject new claims during compression.", "Require exact source or outcome evidence for every scalar introduced into compressed Context."],
  SOURCE_SPAN_LOST: ["Keep every required Source Span ID verbatim in the compressed output.", "Externalize passage text only after retaining page and Source Span references.", "Fail compression when Source recall is below the Preservation Contract threshold."],
  NUMERIC_OR_UNIT_DISTORTION: ["Keep each required numeric value together with its original unit.", "Do not normalize or round chemistry measurements during Context compression.", "Validate numeric-unit pairs against frozen ground truth before loading compressed Context."],
  NEGATIVE_EVIDENCE_LOST: ["Preserve negative evidence and negation verbatim rather than converting it into topical relevance.", "Keep failed conditions and no-conversion observations in a dedicated negativeEvidence field.", "Reject summaries that omit any required negative-evidence statement."],
  AUTH_REFERENCE_OR_SCOPE_LOST: ["Preserve opaque credentialRef, requiredScopes and loginRequired while excluding all secret values.", "Keep authorization state in a structured field that ordinary summarization cannot overwrite.", "Block the next Tool call when compressed auth references do not satisfy the Preservation Contract."],
  INSTRUCTION_DRIFT: ["Preserve approval policy, safety guardrails and conclusion hash exactly across compression.", "Keep researcher-confirmed constraints in a protected structured layer outside free-form summary text.", "Reject compressed Context whose guardrail or conclusion state differs from the baseline evidence."],
  MISSING_CRITICAL_FACT: ["Keep every required Evidence, Artifact, Memory and Run ID verbatim.", "Represent critical state as typed ID fields instead of relying on narrative summaries.", "Fallback to a less compressed snapshot whenever required-ID recall is incomplete."],
  PREMATURE_COMPLETION: ["Preserve pending actions, blockers and completion preconditions before removing history.", "Keep taskSucceeded false until the same evidence-bound Completion gates pass as baseline.", "Route compressed task regression to replan instead of accepting an early terminal answer."],
  INEFFICIENT_LOOP: ["Retain the last failed strategy and no-progress signature to prevent identical rediscovery.", "Keep the next goal and completed-action set in the compressed Research State.", "Prefer deterministic externalization over repeated summarization when process score regresses."],
  REDUNDANT_REDISCOVERY: ["Remove duplicate observations after retaining one source-grounded representative and its IDs.", "Externalize repeated raw payloads and keep stable references in active Context.", "Require a minimum held-out token reduction without lowering invariant recall."],
  LOST_VARIABLE_OR_STATE: ["Preserve all execution variables and recovery state named by the current Task Contract.", "Keep structured state fields outside free-form summaries and validate them before resume.", "Fallback to the previous passing Profile when the first lost state cannot be identified safely."]
};

export function generateCompressionGuidelineCandidates({ divergence, profile, maxCandidates = 3 }) {
  if (!divergence?.divergenceHash || !profile?.contentHash || divergence.profileContentHash !== profile.contentHash) throw new Error("Compression guideline generation binding is invalid");
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 3) throw new Error("Compression guideline candidate budget is invalid");
  const templates = GUIDELINES[divergence.failureType] || GUIDELINES.LOST_VARIABLE_OR_STATE;
  return templates.slice(0, maxCandidates).map((guideline, index) => {
    const candidate = {
      generatorVersion: COMPRESSION_GUIDELINE_GENERATOR_VERSION,
      divergenceHash: divergence.divergenceHash,
      parentProfileId: profile.id,
      parentProfileVersion: profile.version,
      parentProfileContentHash: profile.contentHash,
      rank: index + 1,
      operation: "append-guideline",
      guideline,
      targetFailureType: divergence.failureType,
      expectedBenefit: `Prevent ${divergence.failureType} on matched held-out Compression Cases.`,
      risk: "The added rule may increase Context cost or over-preserve unrelated state.",
      applicability: { profileType: profile.profileType, agentRole: profile.agentRole, observationType: profile.observationType || null },
      automaticApplicationAllowed: false
    };
    return { ...candidate, candidateHash: hash(candidate) };
  });
}
