import assert from "node:assert/strict";
import test from "node:test";
import { buildTypedHandoffContext, compileContextManifest, contextCacheIdentity, evaluateContextManifestContract, getContextContract, listContextContracts } from "../src/index.mjs";

const run = { id: "RUN-1", status: "planned", stateVersion: 2, budget: { maxTokens: 1000 }, proposedState: {}, verifiedState: {}, componentVersions: { roleDefinitions: { "retrieval-worker": 2 } } };
const brief = { id: "BRF-1", version: 1, researchMode: "reaction-optimization", objective: "Retrieve evidence", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: "2026-08-30T00:00:00Z" };
const step = { id: "STEP-1", objective: "Retrieve", outputSchema: "retrieval-v1", sideEffectLevel: "read-only", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"] };

test("Context Contract Registry defines four short versioned Role contracts", () => {
  assert.equal(listContextContracts().length, 4);
  assert.equal(getContextContract("retrieval-worker").version, "retrieval-worker-context-v2");
  assert.throws(() => getContextContract("unknown-role"), /not registered/);
});

test("Context Manifest v2 binds layer order, prompt version and full cache identity", () => {
  const handoff = buildTypedHandoffContext({ fromAgentId: "supervisor-1", toRole: "retrieval-worker", objective: "Retrieve", requiredOutputSchema: "retrieval-v1" });
  const manifest = compileContextManifest({ run, brief, step, roleId: "retrieval-worker", agentId: "retrieval-1", handoffContext: handoff, executionKind: "worker" });
  assert.equal(manifest.promptVersion, "retrieval-worker-v2");
  assert.equal(manifest.contextCacheIdentityVersion, "context-cache-identity-v2");
  assert.match(manifest.promptCacheKey, /^sha256:/);
  assert.equal(evaluateContextManifestContract({ manifest, expected: { runId: run.id, stepId: step.id, agentId: "retrieval-1", agentRole: "retrieval-worker", executionKind: "worker", requireHandoff: true } }).status, "passed");
  const changed = compileContextManifest({ run, brief, step, roleId: "retrieval-worker", agentId: "retrieval-1", sourceSpanIds: ["SRC-2"], executionKind: "worker" });
  assert.notEqual(changed.promptCacheKey, manifest.promptCacheKey);
});

test("Context cache identity preserves historical v1 replay and binds new procedural references in v2", () => {
  const current = compileContextManifest({ run, brief, step, roleId: "retrieval-worker", agentId: "retrieval-1" });
  const legacy = {
    ...current,
    contextCacheIdentityVersion: "context-cache-identity-v1"
  };
  delete legacy.systemProceduralMemoryIds;
  legacy.promptCacheKey = contextCacheIdentity(legacy).cacheKey;
  assert.equal(evaluateContextManifestContract({ manifest: legacy }).status, "passed");

  const systemMemory = {
    id: "MEM-SYSTEM-ROLE-REGISTRY",
    scopeType: "system-procedural",
    effectiveStatus: "active",
    content: {
      protectedLayerAuthority: true,
      instructionBodyCopied: false,
      permissionAuthority: false,
      allowedRoles: ["retrieval-worker"],
      registryRef: "agent-role-registry-v1"
    }
  };
  const withProceduralReference = compileContextManifest({ run, brief, step, roleId: "retrieval-worker", agentId: "retrieval-1", systemProceduralMemory: [systemMemory] });
  assert.deepEqual(withProceduralReference.systemProceduralMemoryIds, [systemMemory.id]);
  assert.deepEqual(withProceduralReference.context.stablePolicy.proceduralMemoryRefs.map((item) => item.id), [systemMemory.id]);
  assert.notEqual(withProceduralReference.promptCacheKey, current.promptCacheKey);
  assert.equal(evaluateContextManifestContract({ manifest: withProceduralReference }).status, "passed");
  const tampered = { ...withProceduralReference, systemProceduralMemoryIds: [] };
  assert.equal(evaluateContextManifestContract({ manifest: tampered }).status, "failed");
});

test("Context evaluator rejects cache, ordering and Handoff drift", () => {
  const manifest = compileContextManifest({ run, brief, step, roleId: "retrieval-worker", agentId: "retrieval-1" });
  const tampered = { ...manifest, promptCacheKey: "sha256:bad", layerOrder: [...manifest.layerOrder].reverse() };
  const evaluation = evaluateContextManifestContract({ manifest: tampered, expected: { requireHandoff: true } });
  assert.equal(evaluation.status, "failed");
  assert.ok(evaluation.findings.some((item) => item.code === "CONTEXT_CACHE_IDENTITY_INVALID"));
  assert.ok(evaluation.findings.some((item) => item.code === "CONTEXT_HANDOFF_REQUIRED"));
});
