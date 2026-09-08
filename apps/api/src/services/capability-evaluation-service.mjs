import crypto from "node:crypto";
import {
  ScholarlyDiscoveryAdapter,
  authorizeSkillSelection,
  defineCapabilityEvaluationCase,
  evaluateCapabilityFallback,
  evaluateCapabilitySet,
  evaluateSkillCapabilityCase,
  evaluateToolCapabilityCase,
  getRolePermissionPolicy,
  routeSkillRequest,
  validateCredentialReference
} from "@auto-r/agent";
import {
  validateCapabilityDeploymentDecisionInput,
  validateCapabilityEvaluationCaseInput,
  validateCapabilityEvaluationRunInput,
  validateCapabilityEvaluationSetInput,
  validateCapabilityFallbackDecisionInput
} from "@auto-r/contracts/agent";
import {
  getCapabilityEvaluationCase,
  getCapabilityEvaluationRun,
  getCapabilityEvaluationRuntime,
  getCapabilityEvaluationSet,
  getCapabilityRequestForFallback,
  getCapabilityResource,
  recordCapabilityDeploymentDecision,
  recordCapabilityEvaluationCase,
  recordCapabilityEvaluationRun,
  recordCapabilityEvaluationSet,
  recordCapabilityFallbackDecision
} from "../repositories/capability-evaluation-repository.mjs";
import { ONLINE_LITERATURE_SKILL_ID, ONLINE_LITERATURE_TOOL_ID, ONLINE_LITERATURE_SKILL_ID_V3, ONLINE_LITERATURE_TOOL_ID_V3, ONLINE_LITERATURE_SKILL_ID_V4, ONLINE_LITERATURE_TOOL_ID_V4 } from "../repositories/agent-tool-repository.mjs";
import { createToolCredentialResolver } from "./tool-credential-vault-service.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function onlineLiteratureFeatureEnabled() {
  return String(process.env.AUTO_R_ENABLE_ONLINE_LITERATURE || "").toLowerCase() === "true";
}

function configuredCredentialLoader(environmentName) {
  const reference = String(process.env[environmentName] || "").trim();
  try { validateCredentialReference(reference); } catch { return null; }
  const resolver = createToolCredentialResolver();
  return () => resolver.resolve(reference, { purpose: environmentName });
}

function credentialReferenceConfigured(environmentName) {
  const reference = String(process.env[environmentName] || "").trim();
  try { validateCredentialReference(reference); return true; } catch { return false; }
}

export function createConfiguredScholarlyDiscoveryAdapter(dependencies = {}) {
  return new ScholarlyDiscoveryAdapter({
    enabled: dependencies.enabled ?? onlineLiteratureFeatureEnabled(),
    includeAbstractText: dependencies.includeAbstractText === true,
    fetchImplementation: dependencies.fetchImplementation,
    egressAuthorizer: dependencies.egressAuthorizer,
    resolver: dependencies.resolver,
    openAlexCredentialLoader: dependencies.openAlexCredentialLoader === undefined
      ? configuredCredentialLoader("SCHOLARLY_OPENALEX_CREDENTIAL_REF")
      : dependencies.openAlexCredentialLoader,
    googleScholarApiKeyLoader: dependencies.googleScholarApiKeyLoader === undefined
      ? configuredCredentialLoader("SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF")
      : dependencies.googleScholarApiKeyLoader,
    unpaywallEmailLoader: dependencies.unpaywallEmailLoader === undefined
      ? configuredCredentialLoader("SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF")
      : dependencies.unpaywallEmailLoader
  });
}

export async function getCapabilityEvaluationStatus(dependencies = {}) {
  const runtime = await (dependencies.getRuntime || getCapabilityEvaluationRuntime)();
  const resources = [];
  for (const [resourceType, resourceId, resourceVersion] of [
    ["tool", ONLINE_LITERATURE_TOOL_ID, "1"],
    ["skill", ONLINE_LITERATURE_SKILL_ID, "2"],
    ["tool", ONLINE_LITERATURE_TOOL_ID_V3, "1"],
    ["skill", ONLINE_LITERATURE_SKILL_ID_V3, "3"],
    ["tool", ONLINE_LITERATURE_TOOL_ID_V4, "1"],
    ["skill", ONLINE_LITERATURE_SKILL_ID_V4, "4"]
  ]) {
    try {
      const resource = await (dependencies.getResource || getCapabilityResource)(resourceType, resourceId, resourceVersion);
      const latestDecision = [...runtime.decisions].reverse().find((item) => item.resourceType === resourceType && item.resourceId === resourceId && item.resourceVersion === resourceVersion) || null;
      resources.push({ resourceType, resourceId, resourceVersion, resourceHash: resource.resourceHash, activationPolicy: resource.definition.activationPolicy, deployed: latestDecision?.action === "activate", latestDecision });
    } catch {
      resources.push({ resourceType, resourceId, resourceVersion, resourceHash: null, activationPolicy: "evaluated-researcher", deployed: false, latestDecision: null });
    }
  }
  return {
    evaluatorVersion: "capability-evaluator-v1",
    onlineLiterature: {
      enabled: onlineLiteratureFeatureEnabled(),
      providers: [
        { id: "chemrxiv", credentialRequired: false, configured: true, contentType: "preprint-not-peer-reviewed" },
        { id: "crossref", credentialRequired: false, configured: true },
        { id: "openalex", credentialRequired: false, configured: true, credentialReferenceConfigured: credentialReferenceConfigured("SCHOLARLY_OPENALEX_CREDENTIAL_REF") },
        { id: "google-scholar", credentialRequired: true, configured: credentialReferenceConfigured("SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF"), credentialReferenceConfigured: credentialReferenceConfigured("SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF"), providerKind: "serpapi-google-scholar" },
        { id: "unpaywall", credentialRequired: true, configured: credentialReferenceConfigured("SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF") }
      ],
      metadataOnly: true,
      fullTextRetrieved: false,
      formalRecordWrite: false
    },
    resources,
    ...runtime
  };
}

export async function createCapabilityEvaluationCase(payload, dependencies = {}) {
  const input = (dependencies.validate || validateCapabilityEvaluationCaseInput)(payload);
  const resource = await (dependencies.getResource || getCapabilityResource)(input.resourceType, input.resourceId, input.resourceVersion);
  if (resource.definition.activationPolicy !== "evaluated-researcher" || resource.definition.status !== "active") throw new Error("Capability resource is not eligible for evaluated deployment");
  if (input.resourceType === "tool") {
    const request = input.definition.request;
    if (!request || request.queryPrivacy !== "public" || request.researcherConfirmed === true
      || !Array.isArray(request.providers) || !request.providers.length) {
      throw new Error("Tool Evaluation Case must freeze a public query without stored authority");
    }
  }
  const evaluationCase = defineCapabilityEvaluationCase(input);
  return (dependencies.recordCase || recordCapabilityEvaluationCase)({ ...input, ...evaluationCase });
}

export async function executeCapabilityEvaluationCase(caseId, payload, dependencies = {}) {
  const input = (dependencies.validateRun || validateCapabilityEvaluationRunInput)(payload);
  const evaluationCase = await (dependencies.getCase || getCapabilityEvaluationCase)(caseId);
  const resource = await (dependencies.getResource || getCapabilityResource)(evaluationCase.resourceType, evaluationCase.resourceId, evaluationCase.resourceVersion);
  let evaluation;
  if (evaluationCase.resourceType === "tool") {
    if (![ONLINE_LITERATURE_TOOL_ID, ONLINE_LITERATURE_TOOL_ID_V3, ONLINE_LITERATURE_TOOL_ID_V4].includes(resource.resourceId)) throw new Error("No Tool evaluator is registered for this resource");
    const adapter = dependencies.adapter || createConfiguredScholarlyDiscoveryAdapter();
    const result = await adapter.search({
      ...evaluationCase.definition.request,
      informationCutoff: evaluationCase.definition.request.informationCutoff || null,
      researcherConfirmed: true
    });
    evaluation = (dependencies.evaluateTool || evaluateToolCapabilityCase)({ evaluationCase, toolDefinition: resource.definition, result });
  } else {
    const request = evaluationCase.definition.request;
    if (!request || request.roleId !== "retrieval-worker") throw new Error("Skill Evaluation Case Request is invalid");
    const candidate = {
      ...resource.definition,
      permissionDomain: "scholarly-discovery",
      serverTrustTier: resource.server.trustTier,
      serverHealth: resource.server.health,
      serverStatus: resource.server.status,
      deploymentEligible: true
    };
    const rolePolicy = getRolePermissionPolicy(request.roleId);
    const routed = routeSkillRequest({ request, candidates: [candidate], rolePolicy, researchMode: request.researchMode });
    const authorization = authorizeSkillSelection({
      request: { ...request, selectedSkillIds: routed.selected.map((item) => item.skillId) },
      decisions: routed.decisions.map((item) => ({ skillId: item.skillId, decision: item.rank == null ? "rejected" : "policy-eligible", rank: item.rank })),
      candidates: [candidate],
      rolePolicy,
      step: {
        workerRole: request.roleId,
        allowedTools: evaluationCase.definition.allowedTools,
        allowedSkills: [resource.resourceId],
        sideEffectLevel: "draft-only"
      },
      requestedSkillIds: [resource.resourceId]
    });
    evaluation = (dependencies.evaluateSkill || evaluateSkillCapabilityCase)({ evaluationCase, skillDefinition: resource.definition, routed, authorization });
  }
  return (dependencies.recordRun || recordCapabilityEvaluationRun)({
    caseId: evaluationCase.id,
    ...evaluation,
    reason: input.reason,
    researcherConfirmed: true,
    idempotencyKey: input.idempotencyKey
  });
}

export async function createCapabilityEvaluationSet(payload, dependencies = {}) {
  const input = (dependencies.validateSet || validateCapabilityEvaluationSetInput)(payload);
  const resource = await (dependencies.getResource || getCapabilityResource)(input.resourceType, input.resourceId, input.resourceVersion);
  const runs = await Promise.all(input.evaluationRunIds.map((id) => (dependencies.getRun || getCapabilityEvaluationRun)(id)));
  const cases = await Promise.all(runs.map((run) => (dependencies.getCase || getCapabilityEvaluationCase)(run.caseId)));
  const evaluated = (dependencies.evaluateSet || evaluateCapabilitySet)({
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    resourceVersion: input.resourceVersion,
    resourceHash: resource.resourceHash,
    cases,
    runs
  });
  return (dependencies.recordSet || recordCapabilityEvaluationSet)({ ...input, ...evaluated });
}

export async function decideCapabilityDeployment(resourceType, resourceId, resourceVersion, payload, dependencies = {}) {
  const input = (dependencies.validateDecision || validateCapabilityDeploymentDecisionInput)(payload);
  const [resource, evaluationSet] = await Promise.all([
    (dependencies.getResource || getCapabilityResource)(resourceType, resourceId, resourceVersion),
    (dependencies.getSet || getCapabilityEvaluationSet)(input.evaluationSetId)
  ]);
  if (evaluationSet.resourceType !== resourceType || evaluationSet.resourceId !== resourceId
    || evaluationSet.resourceVersion !== String(resourceVersion)
    || evaluationSet.resourceHash !== resource.resourceHash
    || input.expectedResourceHash !== resource.resourceHash
    || input.expectedSetHash !== evaluationSet.setHash) throw new Error("Capability deployment binding is stale");
  if (input.action === "activate" && evaluationSet.status !== "passed") throw new Error("Only a passing held-out Capability Set can be activated");
  const body = { resourceType, resourceId, resourceVersion: String(resourceVersion), resourceHash: resource.resourceHash, evaluationSetId: evaluationSet.id, expectedSetHash: evaluationSet.setHash, action: input.action, reason: input.reason };
  return (dependencies.recordDecision || recordCapabilityDeploymentDecision)({ ...input, ...body, decisionHash: hash(body) });
}

const SCHOLARLY_V4_CASES = Object.freeze({
  tool: [
    { key: "suzuki-direct", name: "Enhanced scholarly search · Suzuki direct precedent", query: "4-bromoanisole phenylboronic acid Suzuki 4-methoxybiphenyl direct precedent" },
    { key: "suzuki-mechanism", name: "Enhanced scholarly search · Suzuki mechanism evidence", query: "palladium Suzuki mechanism oxidative addition transmetalation competing evidence" }
  ],
  skill: [
    { key: "optimization", name: "Enhanced scholarly discovery skill · optimization", researchMode: "reaction-optimization" },
    { key: "mechanism", name: "Enhanced scholarly discovery skill · mechanism", researchMode: "mechanism" }
  ]
});

const unwrap = (value, field) => value?.[field] || value;

export async function evaluateAndActivateEnhancedScholarlySearch(payload = {}, dependencies = {}) {
  if (payload.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to evaluate and activate enhanced scholarly search");
  const reason = String(payload.reason || "").trim();
  const idempotencyKey = String(payload.idempotencyKey || "").trim();
  if (!reason || reason.length > 2000 || !idempotencyKey || idempotencyKey.length > 240) throw new Error("Enhanced scholarly search activation input is invalid");
  const initialStatus = await (dependencies.getStatus || getCapabilityEvaluationStatus)();
  const googleScholar = initialStatus.onlineLiterature.providers.find((provider) => provider.id === "google-scholar");
  if (!googleScholar?.configured) throw new Error("Google Scholar SerpApi credential reference is not configured");
  const createCase = dependencies.createCase || createCapabilityEvaluationCase;
  const runCase = dependencies.runCase || executeCapabilityEvaluationCase;
  const createSet = dependencies.createSet || createCapabilityEvaluationSet;
  const deploy = dependencies.deploy || decideCapabilityDeployment;
  const activated = [];
  for (const resourceType of ["tool", "skill"]) {
    const resourceId = resourceType === "tool" ? ONLINE_LITERATURE_TOOL_ID_V4 : ONLINE_LITERATURE_SKILL_ID_V4;
    const resourceVersion = resourceType === "tool" ? "1" : "4";
    const existingResource = initialStatus.resources.find((resource) => resource.resourceType === resourceType && resource.resourceId === resourceId && resource.resourceVersion === resourceVersion);
    if (!existingResource?.resourceHash) throw new Error(`Enhanced scholarly ${resourceType} resource is unavailable`);
    if (existingResource.deployed) { activated.push(existingResource); continue; }
    const runs = [];
    for (const item of SCHOLARLY_V4_CASES[resourceType]) {
      const definition = resourceType === "tool" ? {
        request: { query: item.query, queryPrivacy: "public", providers: ["chemrxiv", "crossref", "openalex", "google-scholar"], maxResults: 8, resolveOpenAccess: false, activationAttempt: idempotencyKey },
        adapterVersion: "scholarly-discovery-adapter-v2",
        requiredProviders: ["chemrxiv", "crossref", "openalex", "google-scholar"],
        minCandidates: 1,
        minDoiCoverage: 0,
        minAccessLabelCoverage: 1
      } : {
        scenario: item.name,
        activationAttempt: idempotencyKey,
        request: { roleId: "retrieval-worker", researchMode: item.researchMode, serverDomain: "scholarly-discovery", capability: "governed enhanced online literature discovery workflow", operation: "search", target: "public scholarly metadata", requiredInputs: ["query", "queryVariants", "providers"], expectedOutput: "metadata-only DOI/title candidates with query-purpose provenance", requiredScopes: ["online-literature:search"], sideEffectLevel: "draft-only", privacyScope: "public", latencyClass: "interactive", maxCandidates: 1, instructionTokenBudget: 900 },
        allowedTools: [ONLINE_LITERATURE_TOOL_ID_V4],
        allowedScopes: ["online-literature:search"],
        maxInstructionTokens: 900
      };
      const created = await createCase({ resourceType, resourceId, resourceVersion, name: item.name, split: "held-out", definition, reason, idempotencyKey: `${idempotencyKey}:${resourceType}:case:${item.key}`, researcherConfirmed: true });
      const evaluationCase = unwrap(created, "evaluationCase");
      const executed = await runCase(evaluationCase.id, { reason, idempotencyKey: `${idempotencyKey}:${resourceType}:run:${item.key}`, researcherConfirmed: true });
      const evaluationRun = unwrap(executed, "evaluationRun");
      if (evaluationRun.status !== "passed") throw new Error(`Enhanced scholarly ${resourceType} held-out Case failed: ${item.name}`);
      runs.push(evaluationRun);
    }
    const setResult = await createSet({ resourceType, resourceId, resourceVersion, evaluationRunIds: runs.map((run) => run.id), reason, idempotencyKey: `${idempotencyKey}:${resourceType}:set`, researcherConfirmed: true });
    const evaluationSet = unwrap(setResult, "evaluationSet");
    if (evaluationSet.status !== "passed") throw new Error(`Enhanced scholarly ${resourceType} Set did not pass`);
    const deployment = await deploy(resourceType, resourceId, resourceVersion, { evaluationSetId: evaluationSet.id, expectedResourceHash: existingResource.resourceHash, expectedSetHash: evaluationSet.setHash, action: "activate", reason, idempotencyKey: `${idempotencyKey}:${resourceType}:deploy`, researcherConfirmed: true });
    activated.push(unwrap(deployment, "decision"));
  }
  return { status: "activated", activated, runtime: await (dependencies.getFinalStatus || getCapabilityEvaluationStatus)() };
}

export async function decideCapabilityFallback(runId, payload, dependencies = {}) {
  const input = (dependencies.validateFallback || validateCapabilityFallbackDecisionInput)(payload);
  const request = await (dependencies.getRequest || getCapabilityRequestForFallback)(input.resourceType, input.requestId);
  if (request.runId !== runId || request.requestHash !== input.expectedRequestHash) throw new Error("Capability fallback Request binding is stale");
  const [primary, fallback, primarySet, fallbackSet] = await Promise.all([
    (dependencies.getResource || getCapabilityResource)(input.resourceType, input.primaryResourceId, "1"),
    (dependencies.getResource || getCapabilityResource)(input.resourceType, input.fallbackResourceId, "1"),
    (dependencies.getSet || getCapabilityEvaluationSet)(input.primaryEvaluationSetId),
    (dependencies.getSet || getCapabilityEvaluationSet)(input.fallbackEvaluationSetId)
  ]);
  const normalize = (resource) => ({
    id: resource.resourceId,
    resourceType: resource.resourceType,
    capabilityClass: [...resource.definition.requiredScopes].sort().join("|"),
    sideEffectLevel: resource.definition.sideEffectLevel,
    privacyClass: [...resource.definition.privacyClasses].sort().join("|")
  });
  const evaluation = (dependencies.evaluateFallback || evaluateCapabilityFallback)({
    requestHash: request.requestHash,
    primary: normalize(primary),
    fallback: normalize(fallback),
    primarySet,
    fallbackSet
  });
  if (input.decision === "allow" && evaluation.status !== "passed") throw new Error("Capability fallback requires compatible passing Sets");
  return (dependencies.recordFallback || recordCapabilityFallbackDecision)({
    runId,
    ...input,
    requestHash: request.requestHash,
    decisionHash: evaluation.decisionHash
  });
}
