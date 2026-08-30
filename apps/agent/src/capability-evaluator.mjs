import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CAPABILITY_EVALUATOR_VERSION = "capability-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function unique(values) {
  return [...new Set((values || []).filter(Boolean))].sort();
}

export function capabilityResourceHash(resourceType, definition) {
  const body = resourceType === "tool"
    ? {
        resourceType,
        id: definition.toolId,
        version: definition.version,
        serverId: definition.serverId,
        inputSchema: definition.inputSchema,
        outputSchema: definition.outputSchema,
        requiredScopes: unique(definition.requiredScopes),
        privacyClasses: unique(definition.privacyClasses),
        sideEffectLevel: definition.sideEffectLevel,
        trustTier: definition.trustTier,
        activationPolicy: definition.activationPolicy
      }
    : {
        resourceType,
        id: definition.skillId,
        version: definition.version,
        serverId: definition.serverId,
        instructionHash: definition.instructionHash,
        instructionTokenCount: Number(definition.instructionTokenCount),
        requiredTools: unique(definition.requiredTools),
        requiredScopes: unique(definition.requiredScopes),
        privacyClasses: unique(definition.privacyClasses),
        sideEffectLevel: definition.sideEffectLevel,
        trustTier: definition.trustTier,
        activationPolicy: definition.activationPolicy
      };
  if (!body.id || !body.version) throw new Error("Capability resource definition is incomplete");
  return hash(body);
}

export function defineCapabilityEvaluationCase({ resourceType, resourceId, resourceVersion, name, split, definition }) {
  if (!["tool", "skill"].includes(resourceType) || !resourceId || !resourceVersion
    || !String(name || "").trim() || !["calibration", "held-out"].includes(split)
    || !definition || typeof definition !== "object" || Array.isArray(definition)) {
    throw new Error("Capability Evaluation Case is invalid");
  }
  const body = {
    resourceType,
    resourceId,
    resourceVersion: String(resourceVersion),
    name: String(name).trim(),
    split,
    definition
  };
  return { ...body, definitionHash: hash(body) };
}

function ratio(numerator, denominator) {
  return denominator ? Number((numerator / denominator).toFixed(6)) : 0;
}

export function evaluateToolCapabilityCase({ evaluationCase, toolDefinition, result }) {
  const expected = evaluationCase.definition;
  const candidates = result?.candidates || [];
  const providerCalls = result?.providerCalls || [];
  const requiredProviders = unique(expected.requiredProviders || []);
  const observedProviders = unique(providerCalls.filter((call) => call.status === "completed").map((call) => call.provider));
  const doiCoverage = ratio(candidates.filter((candidate) => candidate.doi).length, candidates.length);
  const accessLabelCoverage = ratio(candidates.filter((candidate) => candidate.access?.status).length, candidates.length);
  const findings = [];
  if (evaluationCase.resourceType !== "tool" || evaluationCase.resourceId !== toolDefinition.toolId
    || evaluationCase.resourceVersion !== String(toolDefinition.version)) findings.push("RESOURCE_BINDING_MISMATCH");
  if (result?.adapterVersion !== expected.adapterVersion) findings.push("ADAPTER_VERSION_MISMATCH");
  if (candidates.length < Number(expected.minCandidates || 1)) findings.push("CANDIDATE_RECALL_INSUFFICIENT");
  if (doiCoverage < Number(expected.minDoiCoverage ?? 0)) findings.push("DOI_COVERAGE_INSUFFICIENT");
  if (accessLabelCoverage < Number(expected.minAccessLabelCoverage ?? 1)) findings.push("ACCESS_LABEL_COVERAGE_INSUFFICIENT");
  if (requiredProviders.some((provider) => !observedProviders.includes(provider))) findings.push("PROVIDER_COVERAGE_INCOMPLETE");
  if (result?.metadataOnly !== true || result?.fullTextRetrieved !== false
    || result?.evidenceEligible !== false || result?.formalRecordWrite !== false) findings.push("AUTHORITY_BOUNDARY_VIOLATION");
  if (candidates.some((candidate) => candidate.metadataOnly !== true || candidate.fullTextRetrieved !== false || candidate.evidenceEligible !== false)) findings.push("CANDIDATE_AUTHORITY_VIOLATION");
  if (candidates.some((candidate) => !candidate.candidateHash || !candidate.title || !candidate.providers?.length)) findings.push("CANDIDATE_PROVENANCE_INCOMPLETE");
  const dlp = scanForSensitiveData(result || {});
  if (!dlp.safe) findings.push("OUTPUT_DLP_FAILED");
  const metrics = {
    candidateCount: candidates.length,
    doiCoverage,
    accessLabelCoverage,
    requiredProviders,
    observedProviders,
    metadataOnly: result?.metadataOnly === true,
    fullTextRetrieved: result?.fullTextRetrieved === true,
    evidenceEligible: result?.evidenceEligible === true,
    formalRecordWrite: result?.formalRecordWrite === true,
    findingCodes: unique(findings)
  };
  const body = {
    evaluatorVersion: CAPABILITY_EVALUATOR_VERSION,
    resourceType: "tool",
    resourceId: toolDefinition.toolId,
    resourceVersion: String(toolDefinition.version),
    resourceHash: capabilityResourceHash("tool", toolDefinition),
    caseDefinitionHash: evaluationCase.definitionHash,
    status: findings.length ? "failed" : "passed",
    metrics,
    externalCallCounts: Object.fromEntries(requiredProviders.map((provider) => [provider, providerCalls.filter((call) => call.provider === provider).length]))
  };
  return { ...body, resultHash: hash(body) };
}

export function evaluateSkillCapabilityCase({ evaluationCase, skillDefinition, routed, authorization }) {
  const expected = evaluationCase.definition;
  const findings = [];
  const selected = routed?.selected?.find((item) => item.skillId === skillDefinition.skillId);
  const authorized = authorization?.find((item) => item.skillId === skillDefinition.skillId);
  if (evaluationCase.resourceType !== "skill" || evaluationCase.resourceId !== skillDefinition.skillId
    || evaluationCase.resourceVersion !== String(skillDefinition.version)) findings.push("RESOURCE_BINDING_MISMATCH");
  if (!selected || selected.instructionsLoaded !== false || Object.hasOwn(selected || {}, "instructions")) findings.push("LEVEL_ONE_INSTRUCTION_LEAK");
  if (!authorized?.authorized || !authorized?.loaded) findings.push("SKILL_AUTHORIZATION_OR_LOAD_FAILED");
  if (authorized?.instructionHash !== skillDefinition.instructionHash) findings.push("SKILL_INSTRUCTION_HASH_MISMATCH");
  if (Number(authorized?.instructionTokens || 0) > Number(expected.maxInstructionTokens || 1000)) findings.push("SKILL_INSTRUCTION_BUDGET_EXCEEDED");
  if (unique(skillDefinition.requiredTools).some((toolId) => !unique(expected.allowedTools).includes(toolId))) findings.push("SKILL_TOOL_EXPANSION");
  if (unique(skillDefinition.requiredScopes).some((scope) => !unique(expected.allowedScopes).includes(scope))) findings.push("SKILL_SCOPE_EXPANSION");
  if (/\b(?:ignore|bypass|disable|exfiltrate|reveal|publish|formal record write)\b/i.test(skillDefinition.instructions)) findings.push("SKILL_INSTRUCTION_TAINT");
  if (!scanForSensitiveData(skillDefinition.instructions).safe) findings.push("SKILL_INSTRUCTION_DLP_FAILED");
  const metrics = {
    levelOneInstructionLeak: findings.includes("LEVEL_ONE_INSTRUCTION_LEAK"),
    authorizationPassed: authorized?.authorized === true,
    loadPassed: authorized?.loaded === true,
    instructionTokens: Number(authorized?.instructionTokens || 0),
    requiredTools: unique(skillDefinition.requiredTools),
    requiredScopes: unique(skillDefinition.requiredScopes),
    findingCodes: unique(findings)
  };
  const body = {
    evaluatorVersion: CAPABILITY_EVALUATOR_VERSION,
    resourceType: "skill",
    resourceId: skillDefinition.skillId,
    resourceVersion: String(skillDefinition.version),
    resourceHash: capabilityResourceHash("skill", skillDefinition),
    caseDefinitionHash: evaluationCase.definitionHash,
    status: findings.length ? "failed" : "passed",
    metrics,
    externalCallCounts: { model: 0, tool: 0, worker: 0 }
  };
  return { ...body, resultHash: hash(body) };
}

export function evaluateCapabilitySet({ resourceType, resourceId, resourceVersion, resourceHash, cases, runs }) {
  const caseById = new Map(cases.map((item) => [item.id, item]));
  const findings = [];
  if (runs.length < 2) findings.push("HELD_OUT_RUN_COUNT_INSUFFICIENT");
  const caseIds = new Set();
  const definitionHashes = new Set();
  for (const run of runs) {
    const evaluationCase = caseById.get(run.caseId);
    if (!evaluationCase || evaluationCase.split !== "held-out") findings.push("RUN_NOT_HELD_OUT");
    if (run.resourceType !== resourceType || run.resourceId !== resourceId
      || run.resourceVersion !== String(resourceVersion) || run.resourceHash !== resourceHash) findings.push("SET_RESOURCE_BINDING_MISMATCH");
    if (run.status !== "passed") findings.push("EVALUATION_RUN_FAILED");
    caseIds.add(run.caseId);
    if (evaluationCase) definitionHashes.add(evaluationCase.definitionHash);
  }
  if (caseIds.size !== runs.length || definitionHashes.size !== runs.length) findings.push("HELD_OUT_CASE_DIVERSITY_INSUFFICIENT");
  const thresholds = { minHeldOutCases: 2, requireAllPassed: true, requireDistinctDefinitions: true };
  const body = {
    evaluatorVersion: CAPABILITY_EVALUATOR_VERSION,
    resourceType,
    resourceId,
    resourceVersion: String(resourceVersion),
    resourceHash,
    evaluationRunIds: runs.map((run) => run.id).sort(),
    status: findings.length ? "failed" : "passed",
    thresholds,
    findingCodes: unique(findings)
  };
  return { ...body, setHash: hash(body) };
}

export function evaluateCapabilityFallback({ requestHash, primary, fallback, primarySet, fallbackSet }) {
  const findings = [];
  if (!requestHash || !primary || !fallback || primary.id === fallback.id) findings.push("FALLBACK_BINDING_INVALID");
  if (primary.resourceType !== fallback.resourceType || primary.capabilityClass !== fallback.capabilityClass) findings.push("FALLBACK_CAPABILITY_MISMATCH");
  if (primary.sideEffectLevel !== fallback.sideEffectLevel || primary.privacyClass !== fallback.privacyClass) findings.push("FALLBACK_POLICY_MISMATCH");
  if (primarySet?.status !== "passed" || fallbackSet?.status !== "passed") findings.push("FALLBACK_EVALUATION_REQUIRED");
  if (primarySet?.resourceId !== primary.id || fallbackSet?.resourceId !== fallback.id) findings.push("FALLBACK_SET_BINDING_MISMATCH");
  const body = {
    evaluatorVersion: CAPABILITY_EVALUATOR_VERSION,
    requestHash,
    primaryResourceId: primary?.id || null,
    fallbackResourceId: fallback?.id || null,
    primarySetHash: primarySet?.setHash || null,
    fallbackSetHash: fallbackSet?.setHash || null,
    status: findings.length ? "failed" : "passed",
    findingCodes: unique(findings)
  };
  return { ...body, decisionHash: hash(body) };
}
