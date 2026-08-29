import assert from "node:assert/strict";
import test from "node:test";
import { buildPreservationContract, compileContextManifest } from "../src/index.mjs";

const run = { id: "RUN-1", status: "waiting-for-tool", stateVersion: 3, budget: {} };
const brief = { id: "BRF-1", version: 1, researchMode: "reaction-optimization", objective: "Preserve a sourced condition.", scope: [], successCriteria: [], safetyBoundaries: ["researcher approval"], informationCutoff: "2026-08-30T00:00:00Z" };
const step = { id: "STEP-1", objective: "Compress one Observation.", outputSchema: "finding-v1", sideEffectLevel: "read-only", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: [] };
const contract = buildPreservationContract({ requiredIds: ["EVD-1"], requiredSourceRefs: ["LIT:p1"], requiredFields: ["temperature", "unit"], outputSchema: "finding-v1", reason: "Preserve exact scientific state." });

test("Context Compiler derives token savings from real Harness compression output", () => {
  const manifest = compileContextManifest({
    run,
    brief,
    step,
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-1",
    contextManagement: {
      items: [],
      softTokenLimit: 128,
      hardTokenLimit: 1000,
      preservationContract: contract,
      observationCompression: {
        profileVersion: "literature-observation-v1",
        task: { requiredFields: ["temperature", "unit"] },
        observation: { evidenceId: "EVD-1", sourceRefs: ["LIT:p1"], temperature: 80, unit: "C", rawBody: "x".repeat(4000) },
        maxTokens: 200
      }
    }
  });
  assert.equal(manifest.context.compression.observation.profileVersion, "literature-observation-v1");
  assert.equal(manifest.context.compression.observation.observation.temperature, 80);
  assert.ok(manifest.context.compression.observation.externalized.length > 0);
  assert.ok(manifest.contextTokensAfterCompression < manifest.contextTokensBeforeCompression);
  assert.ok(manifest.compressionProfileVersions.includes("literature-observation-v1"));
  assert.match(manifest.context.compression.observation.originalHash, /^sha256:/);
});

test("Context Compiler rejects caller-declared compression token counts", () => {
  assert.throws(() => compileContextManifest({
    run,
    brief,
    step,
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-1",
    contextManagement: { items: [], softTokenLimit: 128, hardTokenLimit: 1000, preservationContract: contract, compressedContextTokens: 10 }
  }), /must be derived/);
});
