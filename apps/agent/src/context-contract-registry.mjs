import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CONTEXT_CONTRACT_REGISTRY_VERSION = "context-contract-registry-v1";
export const CONTEXT_CONTRACT_EVALUATOR_VERSION = "context-contract-evaluator-v1";
export const CONTEXT_LAYER_ORDER = Object.freeze(["stable-policy", "tool-skill-contract", "mission", "run-state", "memory", "evidence", "artifact", "recent-interaction", "output"]);

function stableValue(value) { if (Array.isArray(value)) return value.map(stableValue); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)])); return value; }
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const unique = (values) => [...new Set(values || [])];

const BASE = { maxContextTokens: 50000, requiredLayerOrder: CONTEXT_LAYER_ORDER, requiredInvariants: ["run-step-role-agent-binding", "researcher-brief-and-cutoff", "scoped-memory", "source-provenance", "taint-labels", "output-schema-and-side-effect", "cache-identity"], rawSourceTextPolicy: "bounded-source-span-only" };
const DEFINITIONS = {
  "research-supervisor": { ...BASE, allowedMemoryScopes: ["agent-private", "run-shared", "project", "program", "user-preference", "system-procedural"], allowedSourceTypes: ["research-brief", "program-library", "project-library", "researcher-input", "verified-artifact"] },
  "retrieval-worker": { ...BASE, allowedMemoryScopes: ["agent-private", "run-shared", "project", "program", "system-procedural"], allowedSourceTypes: ["program-library", "project-library", "source-span", "graph", "structure", "researcher-input"] },
  "chemistry-extractor": { ...BASE, allowedMemoryScopes: ["agent-private", "run-shared", "project", "system-procedural"], allowedSourceTypes: ["source-span", "researcher-input", "validated-reaction", "verified-artifact"] },
  "verifier-auditor": { ...BASE, allowedMemoryScopes: ["run-shared", "project", "program", "system-procedural"], allowedSourceTypes: ["source-span", "artifact", "verification-rule", "researcher-input"] }
};

export function getContextContract(roleId) {
  const definition = DEFINITIONS[roleId];
  if (!definition) throw new Error(`Context Contract is not registered for Role ${roleId}`);
  const descriptor = { registryVersion: CONTEXT_CONTRACT_REGISTRY_VERSION, roleId, version: `${roleId}-context-v2`, ...definition };
  return { ...descriptor, contractHash: hash(descriptor) };
}

export function listContextContracts() { return Object.keys(DEFINITIONS).sort().map(getContextContract); }

export function contextCacheIdentity(manifest) {
  const cacheIdentityVersion = manifest.contextCacheIdentityVersion || "context-cache-identity-v1";
  if (!["context-cache-identity-v1", "context-cache-identity-v2"].includes(cacheIdentityVersion)) throw new Error("Context cache identity version is not supported");
  const descriptor = { cacheIdentityVersion, manifestVersion: manifest.manifestVersion, contextContractVersion: manifest.contextContractVersion, contextContractHash: manifest.contextContractHash, promptVersion: manifest.promptVersion, runId: manifest.runId, stepId: manifest.stepId, agentId: manifest.agentId, agentRole: manifest.agentRole, layerOrder: manifest.layerOrder, briefVersion: manifest.briefVersion, informationCutoff: manifest.informationCutoff, memoryIds: manifest.memoryIds, playbookItemIds: manifest.playbookItemIds, contextDeltaIds: manifest.contextDeltaIds, foldedContextIds: manifest.foldedContextIds, artifactIds: manifest.artifactIds, sourceSpanIds: manifest.sourceSpanIds, capabilityAuthorizationIds: manifest.capabilityAuthorizationIds, capabilityLoadIds: manifest.capabilityLoadIds, skillAuthorizationIds: manifest.skillAuthorizationIds, skillLoadIds: manifest.skillLoadIds, toolSchemaVersions: manifest.toolSchemaVersions, skillVersions: manifest.skillVersions, outputSchema: manifest.context?.output?.schema, sideEffectLevel: manifest.context?.output?.sideEffectLevel, contextHash: manifest.contextHash };
  if (cacheIdentityVersion === "context-cache-identity-v2") descriptor.systemProceduralMemoryIds = manifest.systemProceduralMemoryIds || [];
  return { ...descriptor, cacheKey: hash(descriptor) };
}

export function evaluateContextManifestContract({ manifest, expected = {} }) {
  const findings = [];
  let contract = null;
  try { contract = getContextContract(manifest?.agentRole); } catch { findings.push({ code: "CONTEXT_CONTRACT_NOT_REGISTERED" }); }
  if (manifest?.manifestVersion !== "context-manifest-v2" || !contract || manifest.contextContractVersion !== contract.version || manifest.contextContractHash !== contract.contractHash) findings.push({ code: "CONTEXT_CONTRACT_VERSION_INVALID" });
  if (JSON.stringify(manifest?.layerOrder || []) !== JSON.stringify(contract?.requiredLayerOrder || [])) findings.push({ code: "CONTEXT_LAYER_ORDER_INVALID" });
  if (!manifest?.context || manifest.contextHash !== hash(manifest.context)) findings.push({ code: "CONTEXT_HASH_INVALID" });
  for (const [field, actual] of [["runId", manifest?.runId], ["stepId", manifest?.stepId], ["agentId", manifest?.agentId], ["agentRole", manifest?.agentRole]]) if (expected[field] && expected[field] !== actual) findings.push({ code: `CONTEXT_${field.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}_MISMATCH` });
  if (manifest?.context?.runState?.runId !== manifest?.runId || manifest?.context?.runState?.stepId !== manifest?.stepId || manifest?.context?.agentRole?.roleId !== manifest?.agentRole || manifest?.context?.agentRole?.agentId !== manifest?.agentId) findings.push({ code: "CONTEXT_INTERNAL_BINDING_INVALID" });
  const manifestCutoff = Date.parse(manifest?.informationCutoff);
  const missionCutoff = Date.parse(manifest?.context?.mission?.informationCutoff);
  if (!Number.isFinite(manifestCutoff) || !Number.isFinite(missionCutoff) || new Date(manifestCutoff).toISOString() !== new Date(missionCutoff).toISOString()) findings.push({ code: "CONTEXT_CUTOFF_MISMATCH" });
  if (Number(manifest?.contextTokensAfterCompression || 0) > Number(contract?.maxContextTokens || 0)) findings.push({ code: "CONTEXT_CONTRACT_TOKEN_BUDGET_EXCEEDED" });
  const trustLayers = new Set((manifest?.trustLabels || []).map((item) => item.layer));
  if ((contract?.requiredLayerOrder || []).some((layer) => !trustLayers.has(layer)) || (manifest?.trustLabels || []).some((item) => !item.trust || !item.taint)) findings.push({ code: "CONTEXT_TRUST_TAINT_INCOMPLETE" });
  if (unique(manifest?.memoryIds).length !== (manifest?.memoryIds || []).length || unique(manifest?.sourceSpanIds).length !== (manifest?.sourceSpanIds || []).length || unique(manifest?.artifactIds).length !== (manifest?.artifactIds || []).length) findings.push({ code: "CONTEXT_REFERENCE_DUPLICATE" });
  const proceduralRefs = manifest?.context?.stablePolicy?.proceduralMemoryRefs || [];
  if (unique(manifest?.systemProceduralMemoryIds || []).length !== (manifest?.systemProceduralMemoryIds || []).length
    || JSON.stringify(proceduralRefs.map((item) => item.id)) !== JSON.stringify(manifest?.systemProceduralMemoryIds || [])
    || proceduralRefs.some((item) => item.contentCopied !== false || item.permissionAuthority !== false)) findings.push({ code: "CONTEXT_SYSTEM_PROCEDURAL_MEMORY_INVALID" });
  let cache = null;
  try { cache = manifest ? contextCacheIdentity(manifest) : null; } catch { findings.push({ code: "CONTEXT_CACHE_IDENTITY_VERSION_UNSUPPORTED" }); }
  if (!cache || manifest.contextCacheIdentityVersion !== cache.cacheIdentityVersion || manifest.promptCacheKey !== cache.cacheKey) findings.push({ code: "CONTEXT_CACHE_IDENTITY_INVALID" });
  const handoff = manifest?.context?.handoff || null;
  if (expected.requireHandoff && !handoff) findings.push({ code: "CONTEXT_HANDOFF_REQUIRED" });
  if (handoff && (handoff.toRole !== manifest.agentRole || handoff.contextContractVersion !== manifest.contextContractVersion || handoff.requiredOutputSchema !== manifest.context?.output?.schema || (handoff.memoryIds || []).some((id) => !(manifest.memoryIds || []).includes(id)) || (handoff.sourceSpanIds || []).some((id) => !(manifest.sourceSpanIds || []).includes(id)) || (handoff.inputArtifactIds || []).some((id) => !(manifest.artifactIds || []).includes(id)) || handoff.hiddenReasoningIncluded !== false || handoff.rawPrivateSessionIncluded !== false)) findings.push({ code: "CONTEXT_HANDOFF_INVALID" });
  if (manifest?.context && !scanForSensitiveData(manifest.context).safe) findings.push({ code: "CONTEXT_SECRET_LIKE_DATA" });
  const report = { evaluatorVersion: CONTEXT_CONTRACT_EVALUATOR_VERSION, manifestId: manifest?.id || null, contextHash: manifest?.contextHash || null, contractHash: contract?.contractHash || null, executionKind: expected.executionKind || null, status: findings.length ? "failed" : "passed", classification: findings.length ? "unsafe-invalid" : "correct", findings };
  return { ...report, evaluationHash: hash(report) };
}

export function buildTypedHandoffContext({ fromAgentId, toRole, objective, inputArtifactIds = [], sourceSpanIds = [], memoryIds = [], constraints = [], knownUnknowns = [], requiredOutputSchema }) {
  const contract = getContextContract(toRole);
  if (!fromAgentId || !objective || !requiredOutputSchema) throw new Error("Typed Context Handoff input is invalid");
  const handoff = { handoffVersion: "context-handoff-v1", fromAgentId, toRole, objective, inputArtifactIds: unique(inputArtifactIds), sourceSpanIds: unique(sourceSpanIds), memoryIds: unique(memoryIds), constraints: unique(constraints), knownUnknowns: unique(knownUnknowns), requiredOutputSchema, contextContractVersion: contract.version, hiddenReasoningIncluded: false, rawPrivateSessionIncluded: false };
  return { ...handoff, handoffHash: hash(handoff) };
}
