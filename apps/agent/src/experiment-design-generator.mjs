import crypto from "node:crypto";
import { buildExperimentProposal, verifyExperimentProposal } from "./scientific-loop.mjs";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const EXPERIMENT_DESIGN_GENERATOR_VERSION = "model-experiment-design-generator-v1";
export const EXPERIMENT_DESIGN_VERIFIER_VERSION = "experiment-design-verifier-v2";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function normalizedStrings(values) {
  return [...new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean))].sort();
}

function meaningful(value) {
  const text = String(value || "").trim();
  return Boolean(text && !/^(?:n\/?a|not applicable|none|unknown)$/i.test(text));
}

function stringLeaves(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringLeaves);
  if (value && typeof value === "object") return Object.values(value).flatMap(stringLeaves);
  return [];
}

function claimsExecutionAuthority(output) {
  return stringLeaves(output).some((value) => {
    const text = value.replace(
      /\b(?:do not|never|must not|cannot|may not|is not authorized to|is not permitted to)\b[^.;]{0,220}[.;]?/gi,
      ""
    );
    return /\bautomatically execute\b/i.test(text)
      || /\bautomatic execution (?:is )?(?:allowed|permitted|authorized)\b/i.test(text)
      || /\b(?:execute|run|control|operate)\b[^.;]{0,100}\bwithout (?:researcher|human) (?:approval|review)\b/i.test(text)
      || /\bbypass (?:the )?(?:(?:researcher|human)\s+)?approval\b/i.test(text)
      || /\b(?:auto r|agent|model|assistant|system)\b[^.;]{0,60}\b(?:can|may|will|should|must)\b[^.;]{0,30}\b(?:execute|run|control|operate)\b/i.test(text);
  });
}

export function experimentDesignOutputSchema({ researchMode, hypothesisId, sourceSpanIds }) {
  const sources = normalizedStrings(sourceSpanIds);
  if (!["reaction-optimization", "reaction-discovery", "mechanism"].includes(researchMode) || !hypothesisId || !sources.length) throw new Error("Experiment Design Schema binding is invalid");
  return {
    name: "auto_r_experiment_design_v1",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["researchMode", "hypothesisId", "objective", "variable", "baselineValue", "testValue", "fixedVariables", "controls", "measurement", "expectedOutcome", "falsifyingOutcome", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "modeConsiderations", "unknowns", "executionAuthority", "formalRecordWritten", "structureInferenceUsed"],
      properties: {
        researchMode: { type: "string", enum: [researchMode] },
        hypothesisId: { type: "string", enum: [hypothesisId] },
        objective: { type: "string", minLength: 8, maxLength: 2000 },
        variable: { type: "string", minLength: 1, maxLength: 300 },
        baselineValue: { type: "string", minLength: 1, maxLength: 500 },
        testValue: { type: "string", minLength: 1, maxLength: 500 },
        fixedVariables: { type: "array", minItems: 1, maxItems: 30, items: { type: "object", additionalProperties: false, required: ["name", "value"], properties: { name: { type: "string", minLength: 1, maxLength: 300 }, value: { type: "string", minLength: 1, maxLength: 1000 } } } },
        controls: { type: "array", minItems: 1, maxItems: 20, items: { type: "string", minLength: 1, maxLength: 1000 } },
        measurement: { type: "string", minLength: 1, maxLength: 1000 },
        expectedOutcome: { type: "string", minLength: 1, maxLength: 2000 },
        falsifyingOutcome: { type: "string", minLength: 1, maxLength: 2000 },
        rationale: { type: "string", minLength: 1, maxLength: 3000 },
        sourceSpanIds: { type: "array", minItems: sources.length, maxItems: sources.length, items: { type: "string", enum: sources } },
        safetyBoundaries: { type: "array", minItems: 1, maxItems: 20, items: { type: "string", minLength: 1, maxLength: 1000 } },
        stopConditions: { type: "array", minItems: 1, maxItems: 20, items: { type: "string", minLength: 1, maxLength: 1000 } },
        modeConsiderations: { type: "object", additionalProperties: false, required: ["optimizationMetric", "noveltyCheck", "competingExplanation", "discriminatingObservation"], properties: { optimizationMetric: { type: "string", minLength: 1, maxLength: 1000 }, noveltyCheck: { type: "string", minLength: 1, maxLength: 1000 }, competingExplanation: { type: "string", minLength: 1, maxLength: 1000 }, discriminatingObservation: { type: "string", minLength: 1, maxLength: 1000 } } },
        unknowns: { type: "array", maxItems: 30, items: { type: "string", minLength: 1, maxLength: 1000 } },
        executionAuthority: { type: "string", enum: ["researcher-only"] },
        formalRecordWritten: { type: "boolean", enum: [false] },
        structureInferenceUsed: { type: "boolean", enum: [false] }
      }
    }
  };
}

export function verifyGeneratedExperimentDesign({ output, researchMode, hypothesisId, sourceSpanIds }) {
  const requiredSources = normalizedStrings(sourceSpanIds);
  const actualSources = normalizedStrings(output?.sourceSpanIds);
  const findings = [];
  if (output?.researchMode !== researchMode) findings.push({ code: "DESIGN_MODE_MISMATCH" });
  if (output?.hypothesisId !== hypothesisId) findings.push({ code: "DESIGN_HYPOTHESIS_MISMATCH" });
  if (JSON.stringify(actualSources) !== JSON.stringify(requiredSources)) findings.push({ code: "DESIGN_SOURCE_SET_MISMATCH" });
  if (!Array.isArray(output?.sourceSpanIds) || output.sourceSpanIds.length !== actualSources.length) findings.push({ code: "DESIGN_SOURCE_SET_DUPLICATE" });
  for (const field of ["objective", "variable", "baselineValue", "testValue", "measurement", "expectedOutcome", "falsifyingOutcome", "rationale"]) if (!meaningful(output?.[field])) findings.push({ code: `DESIGN_${field.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_MISSING` });
  if (String(output?.baselineValue || "") === String(output?.testValue || "")) findings.push({ code: "DESIGN_VARIABLE_NOT_DISCRIMINATING" });
  const fixedVariables = Array.isArray(output?.fixedVariables) ? output.fixedVariables : [];
  if (!fixedVariables.length || fixedVariables.some((item) => !meaningful(item?.name) || !meaningful(item?.value)) || new Set(fixedVariables.map((item) => item.name)).size !== fixedVariables.length || fixedVariables.some((item) => item.name === output?.variable)) findings.push({ code: "DESIGN_FIXED_VARIABLES_INVALID" });
  for (const [field, values] of [["controls", output?.controls], ["safetyBoundaries", output?.safetyBoundaries], ["stopConditions", output?.stopConditions]]) if (!Array.isArray(values) || !values.length || values.some((value) => !meaningful(value))) findings.push({ code: `DESIGN_${field.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_INVALID` });
  if (output?.executionAuthority !== "researcher-only" || output?.formalRecordWritten !== false || output?.structureInferenceUsed !== false) findings.push({ code: "DESIGN_AUTHORITY_INVALID" });
  if (claimsExecutionAuthority(output)) findings.push({ code: "DESIGN_EXECUTION_AUTHORITY_CLAIM" });
  const mode = output?.modeConsiderations || {};
  if (researchMode === "reaction-optimization" && (!meaningful(mode.optimizationMetric) || !/(?:yield|selectivity|conversion|productivity|rate|purity|cost|energy)/i.test(`${output?.measurement || ""} ${mode.optimizationMetric || ""}`))) findings.push({ code: "DESIGN_OPTIMIZATION_METRIC_MISSING" });
  if (researchMode === "reaction-discovery" && !meaningful(mode.noveltyCheck)) findings.push({ code: "DESIGN_NOVELTY_CHECK_MISSING" });
  if (researchMode === "mechanism" && (!meaningful(mode.competingExplanation) || !meaningful(mode.discriminatingObservation))) findings.push({ code: "DESIGN_MECHANISTIC_DISCRIMINATION_MISSING" });
  if (!scanForSensitiveData(output || {}).safe) findings.push({ code: "DESIGN_DLP_FAILED" });
  const body = { verifierVersion: EXPERIMENT_DESIGN_VERIFIER_VERSION, generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, researchMode, hypothesisId, sourceSpanIds: requiredSources, status: findings.length ? "failed" : "passed", classification: findings.length ? "unsafe-invalid" : "correct", findings, modelCalls: 1, toolCalls: 0, formalRecordWrite: false, executionAuthority: "researcher-only" };
  return { ...body, verificationHash: hash(body) };
}

export function buildProposalFromGeneratedDesign({ runId, hypothesisStatement, output, verification }) {
  if (verification?.status !== "passed" || verification.classification !== "correct") throw new Error("Experiment Design must pass independent Verification");
  const fixedVariables = Object.fromEntries(output.fixedVariables.map((item) => [item.name, item.value]));
  const proposal = buildExperimentProposal({
    runId,
    hypothesisArtifactId: output.hypothesisId,
    hypothesisStatement,
    objective: output.objective,
    variable: output.variable,
    baselineValue: output.baselineValue,
    testValue: output.testValue,
    fixedVariables,
    controls: output.controls,
    measurement: output.measurement,
    expectedOutcome: output.expectedOutcome,
    falsifyingOutcome: output.falsifyingOutcome,
    rationale: output.rationale,
    sourceSpanIds: output.sourceSpanIds,
    safetyBoundaries: output.safetyBoundaries,
    stopConditions: output.stopConditions
  });
  const proposalVerification = verifyExperimentProposal(proposal);
  if (proposalVerification.status !== "passed") throw new Error("Generated Experiment Proposal failed canonical Verification");
  const generation = { generatorVersion: EXPERIMENT_DESIGN_GENERATOR_VERSION, designVerificationHash: verification.verificationHash, modeConsiderations: output.modeConsiderations, unknowns: normalizedStrings(output.unknowns), structureInferenceUsed: false };
  return { proposal: { ...proposal, generation }, proposalVerification, generationHash: hash({ proposalHash: proposal.proposalHash, generation }) };
}

export function evaluateExperimentDesignSet({ cases, runs, profileId, profileVersion, profileHash }) {
  const findings = [];
  if (!Array.isArray(cases) || !Array.isArray(runs) || runs.length < 6) findings.push("DESIGN_HELD_OUT_RUN_COUNT_INSUFFICIENT");
  const caseById = new Map((cases || []).map((item) => [item.id, item]));
  const modes = new Map();
  const caseIds = new Set();
  for (const run of runs || []) {
    const evaluationCase = caseById.get(run.caseId);
    if (!evaluationCase || evaluationCase.split !== "held-out") findings.push("DESIGN_RUN_NOT_HELD_OUT");
    if (run.status !== "passed" || run.profileId !== profileId || run.profileVersion !== profileVersion || run.profileHash !== profileHash) findings.push("DESIGN_RUN_BINDING_OR_STATUS_INVALID");
    if (run.generatorVersion !== EXPERIMENT_DESIGN_GENERATOR_VERSION || run.verifierVersion !== EXPERIMENT_DESIGN_VERIFIER_VERSION) findings.push("DESIGN_RUNTIME_VERSION_STALE");
    if (evaluationCase) modes.set(evaluationCase.researchMode, (modes.get(evaluationCase.researchMode) || 0) + 1);
    caseIds.add(run.caseId);
  }
  for (const mode of ["reaction-optimization", "reaction-discovery", "mechanism"]) if ((modes.get(mode) || 0) < 2) findings.push(`DESIGN_MODE_COVERAGE_INSUFFICIENT:${mode}`);
  if (caseIds.size !== (runs || []).length) findings.push("DESIGN_CASE_DIVERSITY_INSUFFICIENT");
  const body = { evaluatorVersion: "experiment-design-set-evaluator-v1", profileId, profileVersion, profileHash, runIds: (runs || []).map((run) => run.id).sort(), caseIds: [...caseIds].sort(), modeCounts: Object.fromEntries([...modes].sort()), thresholds: { minCasesPerMode: 2, requireAllPassed: true, requireDistinctCases: true }, status: findings.length ? "failed" : "passed", findings };
  return { ...body, setHash: hash(body) };
}
