import crypto from "node:crypto";

export const EXPERIMENT_PROPOSAL_VERSION = "experiment-proposal-v1";
export const RESULT_ANALYSIS_VERSION = "result-analysis-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function buildExperimentProposal({ runId, hypothesisArtifactId, hypothesisStatement, objective, variable, baselineValue, testValue, fixedVariables = {}, controls = [], measurement, expectedOutcome, falsifyingOutcome, rationale, sourceSpanIds = [], safetyBoundaries = [], stopConditions = [] }) {
  if (!runId || !hypothesisArtifactId || !hypothesisStatement || !objective || !variable || baselineValue == null || testValue == null || !measurement || !expectedOutcome || !falsifyingOutcome || !rationale || !sourceSpanIds.length) throw new Error("Experiment Proposal input is incomplete");
  if (String(baselineValue) === String(testValue)) throw new Error("Experiment Proposal test value must differ from baseline");
  const proposal = {
    proposalVersion: EXPERIMENT_PROPOSAL_VERSION,
    runId,
    hypothesisArtifactId,
    hypothesisStatement,
    objective,
    experiment: {
      change: { variable, baselineValue, testValue },
      fixedVariables,
      controls: [...new Set(controls)],
      measurement,
      expectedOutcome,
      falsifyingOutcome
    },
    rationale,
    sourceSpanIds: [...new Set(sourceSpanIds)].sort(),
    safetyBoundaries: [...new Set(safetyBoundaries)],
    stopConditions: [...new Set(stopConditions)],
    executionAuthority: "researcher-only",
    status: "draft",
    formalRecordWritten: false
  };
  return { ...proposal, proposalHash: hash(proposal) };
}

export function analyzeExperimentResult({ runId, proposalCandidateId, proposal, experimentResultId, observedOutcome, observedValue = null, expectedValue = null, tolerance = null, sourceRecordIds = [], limitations = [] }) {
  if (!runId || !proposalCandidateId || !proposal?.proposalHash || !experimentResultId || !observedOutcome || !sourceRecordIds.length) throw new Error("Result Analysis input is incomplete");
  let classification = "inconclusive";
  let deviation = null;
  if (observedValue != null && expectedValue != null && Number.isFinite(Number(observedValue)) && Number.isFinite(Number(expectedValue))) {
    deviation = Number(observedValue) - Number(expectedValue);
    const boundedTolerance = tolerance == null ? 0 : Math.max(0, Number(tolerance));
    classification = Math.abs(deviation) <= boundedTolerance ? "matches-expectation" : deviation > 0 ? "exceeds-expectation" : "contradicts-expectation";
  } else if (/success|expected|match|improv/i.test(observedOutcome)) classification = "matches-expectation";
  else if (/fail|decreas|contradict|worse/i.test(observedOutcome)) classification = "contradicts-expectation";
  else if (/partial|mixed/i.test(observedOutcome)) classification = "partially-matches";
  const nextAction = classification === "matches-expectation" || classification === "exceeds-expectation"
    ? "Replicate the result and test the nearest boundary condition while keeping all other variables fixed."
    : classification === "contradicts-expectation"
      ? "Check measurement and execution validity, then run the discriminating control before changing a second variable."
      : "Resolve the missing or ambiguous measurement before updating the Hypothesis.";
  const analysis = {
    analysisVersion: RESULT_ANALYSIS_VERSION,
    runId,
    proposalCandidateId,
    proposalHash: proposal.proposalHash,
    experimentResultId,
    observedOutcome,
    observedValue: observedValue == null ? null : Number(observedValue),
    expectedValue: expectedValue == null ? null : Number(expectedValue),
    tolerance: tolerance == null ? null : Number(tolerance),
    deviation,
    classification,
    hypothesisImpact: classification === "contradicts-expectation" ? "weaken" : classification === "inconclusive" || classification === "partially-matches" ? "unchanged" : "strengthen",
    nextAction,
    sourceRecordIds: [...new Set(sourceRecordIds)].sort(),
    limitations: [...new Set(limitations)],
    status: "draft",
    formalRecordWritten: false
  };
  return { ...analysis, analysisHash: hash(analysis) };
}
