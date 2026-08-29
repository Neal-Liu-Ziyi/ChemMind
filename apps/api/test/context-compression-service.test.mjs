import assert from "node:assert/strict";
import test from "node:test";
import { buildPreservationContract, compileContextManifest } from "@auto-r/agent";
import { recordRunContextCompression, registerContextCompressionProfile } from "../src/services/context-compression-service.mjs";

const contract = buildPreservationContract({ requiredIds: ["EVD-1"], requiredSourceRefs: ["LIT:p1"], requiredFields: ["temperature", "unit"], outputSchema: "finding-v1", reason: "Preserve exact sourced conditions." });
const manifest = { id: "CTX-1", ...compileContextManifest({
  run: { id: "RUN-1", status: "waiting-for-tool", stateVersion: 2, budget: {} },
  brief: { id: "BRF-1", version: 1, researchMode: "reaction-optimization", objective: "Extract one condition.", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: "2026-08-30T00:00:00Z" },
  step: { id: "STEP-1", objective: "Compress literature output.", outputSchema: "finding-v1", sideEffectLevel: "read-only", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: [] },
  roleId: "retrieval-worker",
  agentId: "retrieval-worker-1",
  sessionEventIds: ["ASE-1"],
  contextManagement: {
    items: [],
    softTokenLimit: 128,
    hardTokenLimit: 1000,
    preservationContract: contract,
    observationCompression: {
      profileVersion: "literature-observation-v1",
      task: { requiredFields: ["temperature", "unit"] },
      observation: { evidenceId: "EVD-1", sourceRefs: ["LIT:p1"], temperature: 80, unit: "C", rawBody: "x".repeat(3000) },
      maxTokens: 200
    }
  }
}) };

const profile = {
  id: "literature-observation",
  version: 1,
  profileRef: "literature-observation-v1",
  status: "evaluation",
  profileType: "observation",
  agentRole: "retrieval-worker",
  preservedInvariantTypes: ["required-id", "source-ref", "numeric-unit"],
  removedCategories: ["raw-body"],
  preservationContractVersion: "context-preservation-v1"
};

test("Compression Profile registration stores a stable candidate hash", async () => {
  let stored;
  const result = await registerContextCompressionProfile({
    profileId: profile.id,
    profileType: profile.profileType,
    agentRole: profile.agentRole,
    observationType: "literature",
    guidelines: ["Keep exact Source Span IDs and numeric units."],
    preservedInvariantTypes: profile.preservedInvariantTypes,
    removedCategories: profile.removedCategories,
    preservationContractVersion: profile.preservationContractVersion,
    reason: "Register evaluation-only Profile.",
    idempotencyKey: "profile-1",
    researcherConfirmed: true
  }, { createProfile: async (input) => { stored = input; return input; } });
  assert.equal(result.profileId, profile.id);
  assert.match(stored.contentHash, /^sha256:/);
  assert.equal(stored.status, undefined);
  await assert.rejects(
    registerContextCompressionProfile({ profileId: "unsafe-profile", profileType: "observation", agentRole: "retrieval-worker", observationType: "literature", guidelines: ["Use apiKey sk-1234567890abcdefghijkl directly."], preservedInvariantTypes: ["source-ref"], removedCategories: [], preservationContractVersion: "context-preservation-v1", reason: "Must fail.", idempotencyKey: "unsafe-profile-1", researcherConfirmed: true }, { createProfile: async () => { throw new Error("must not persist"); } }),
    (error) => error.code === "CONTEXT_COMPRESSION_PROFILE_SECRET_BLOCKED"
  );
});

test("Context Compression Record accepts only the exact Harness snapshot and Profile", async () => {
  let stored;
  const result = await recordRunContextCompression("RUN-1", {
    profileId: profile.id,
    profileVersion: profile.version,
    contextManifestId: manifest.id,
    compressionType: "observation",
    reason: "Bind actual deterministic output.",
    idempotencyKey: "record-1",
    researcherConfirmed: true
  }, {
    getRun: async () => ({ run: { id: "RUN-1", projectId: "PRJ-1" }, contextManifests: [manifest] }),
    getProfile: async () => profile,
    getDecision: async () => null,
    createRecord: async (input) => { stored = input; return { record: input, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(stored.compressorKind, "deterministic");
  assert.deepEqual(stored.externalCalls, { model: 0, tool: 0, worker: 0 });
  assert.ok(stored.tokensAfter < stored.tokensBefore);
  assert.match(stored.recordHash, /^sha256:/);
  await assert.rejects(
    recordRunContextCompression("RUN-1", { profileId: profile.id, profileVersion: 2, contextManifestId: manifest.id, compressionType: "observation", reason: "Wrong version.", idempotencyKey: "record-2", researcherConfirmed: true }, { getRun: async () => ({ run: { id: "RUN-1", projectId: "PRJ-1" }, contextManifests: [manifest] }), getProfile: async () => ({ ...profile, version: 2, profileRef: "literature-observation-v2" }), getDecision: async () => null }),
    /exact Compression Profile version/
  );
});
