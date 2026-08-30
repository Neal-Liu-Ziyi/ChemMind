import assert from "node:assert/strict";
import test from "node:test";
import { buildVectorIndexSourceSnapshot, defineVectorIndexProfile, memoryEmbeddingInputHash, verifyVectorIndexBuild } from "@auto-r/agent";
import { buildAgentVectorIndex, evaluateAgentVectorIndexBuildParity, prepareAgentVectorIndexProfile, rankAuthorizedAgentMemoryEmbeddingsWithVectorIndex } from "../src/services/vector-index-service.mjs";

const approved = { profile: { id: "EMB-PROFILE", version: 1, dimensions: 3, contentHash: "sha256:embedding-profile" }, evaluationSet: { id: "SET-1" } };
const records = [
  { embeddingId: "EMB-1", memoryId: "MEM-1", memoryInputHash: "sha256:input-1", sourceRefsHash: "sha256:source-1", sourceRefs: ["SRC-1"], vectorHash: "sha256:vector-1", dimensions: 3, vector: [1, 0, 0], invalidated: false },
  { embeddingId: "EMB-2", memoryId: "MEM-2", memoryInputHash: "sha256:input-2", sourceRefsHash: "sha256:source-2", sourceRefs: ["SRC-2"], vectorHash: "sha256:vector-2", dimensions: 3, vector: [0, 1, 0], invalidated: false },
  { embeddingId: "EMB-OLD", memoryId: "MEM-OLD", memoryInputHash: "sha256:input-old", sourceRefsHash: "sha256:source-old", sourceRefs: ["SRC-OLD"], vectorHash: "sha256:vector-old", dimensions: 3, vector: [0, 0, 1], invalidated: true }
];

test("Vector Index Profile preparation requires explicit local enablement and deployment-ready dimensions", async () => {
  let created;
  const profile = await prepareAgentVectorIndexProfile({ embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, expectedDimensions: 3, reason: "Prepare exact derivative index.", idempotencyKey: "profile-1", researcherConfirmed: true }, {
    settings: () => ({ enabled: true, configured: true, endpointHash: "sha256:endpoint" }),
    getDeploymentReadyProfile: async () => approved,
    adapter: { prepare: async ({ profileHash }) => ({ reachable: true, extensionInstalled: true, extensionVersion: "0.8.6", tableReady: true, dimensions: 3, profileHash }) },
    createProfile: async (input) => { created = input; return { id: "VIDXP-1", ...input }; }
  });
  assert.equal(profile.embeddingProfileId, "EMB-PROFILE");
  assert.equal(created.profile.backend, "pgvector");
  assert.equal(created.profile.exact, true);
  await assert.rejects(prepareAgentVectorIndexProfile({ embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, expectedDimensions: 3, reason: "Prepare.", idempotencyKey: "profile-2", researcherConfirmed: true }, { settings: () => ({ enabled: false, configured: true }) }), /explicitly enabled/);
});

test("Vector Index Build copies only active authoritative Embeddings and verifies the derivative snapshot", async () => {
  const profile = { id: "VIDXP-1", embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, dimensions: 3, endpointHash: "sha256:endpoint", profileHash: "sha256:index-profile" };
  let copied;
  const build = await buildAgentVectorIndex("VIDXP-1", { reason: "Build exact derivative snapshot.", idempotencyKey: "build-1", researcherConfirmed: true }, {
    getProfile: async () => profile,
    getDeploymentReadyProfile: async () => approved,
    listSource: async () => records,
    settings: () => ({ enabled: true, configured: true, endpointHash: "sha256:endpoint" }),
    adapter: { replaceSnapshot: async (input) => { copied = input.records; return { snapshotHash: "sha256:derivative", profileHash: input.profileHash, sourceSnapshotHash: input.sourceSnapshotHash, records: input.records.map(({ vector, dimensions, invalidated, sourceRefs, ...record }) => record) }; } },
    recordBuild: async (input) => ({ id: "VIDXB-1", status: input.verification.status, ...input })
  });
  assert.deepEqual(copied.map((record) => record.embeddingId), ["EMB-1", "EMB-2"]);
  assert.equal(build.verification.status, "passed");
});

test("Vector Index Parity compares deterministic stored queries with exact array ranking", async () => {
  const source = buildVectorIndexSourceSnapshot({ embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, dimensions: 3, records });
  const derivative = { snapshotHash: "sha256:derivative", sourceSnapshotHash: source.sourceSnapshotHash, records: records.filter((record) => !record.invalidated).map(({ vector, dimensions, invalidated, sourceRefs, ...record }) => record) };
  const verification = verifyVectorIndexBuild({ sourceSnapshot: source, derivativeSnapshot: derivative });
  const profile = { id: "VIDXP-1", embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, dimensions: 3, profile: defineVectorIndexProfile({ backend: "pgvector", dimensions: 3, exact: true }), profileHash: "sha256:index-profile" };
  const build = { id: "VIDXB-1", profileId: profile.id, status: "passed", sourceSnapshotHash: source.sourceSnapshotHash, derivativeSnapshotHash: derivative.snapshotHash, buildHash: "sha256:build", verification };
  const parity = await evaluateAgentVectorIndexBuildParity(build.id, { reason: "Evaluate exact parity.", idempotencyKey: "parity-1", researcherConfirmed: true }, {
    getBuild: async () => build,
    getProfile: async () => profile,
    listSource: async () => records,
    settings: () => ({ enabled: true, configured: true }),
    adapter: {
      readSnapshot: async () => derivative,
      rankExact: async ({ queryVector }) => queryVector[0] === 1
        ? [{ embeddingId: "EMB-1", memoryId: "MEM-1", score: 1, rank: 1 }, { embeddingId: "EMB-2", memoryId: "MEM-2", score: 0, rank: 2 }]
        : [{ embeddingId: "EMB-2", memoryId: "MEM-2", score: 1, rank: 1 }, { embeddingId: "EMB-1", memoryId: "MEM-1", score: 0, rank: 2 }]
    },
    recordParity: async (input) => ({ id: "VIDXQ-1", status: input.parity.status, ...input })
  });
  assert.equal(parity.status, "passed");
  assert.equal(parity.results.length, 2);
  assert.equal(parity.parity.gates.noInvalidatedLeaks, true);
});

test("Vector Index runtime ranking falls back to the exact array baseline when deployment is unavailable", async () => {
  const baseline = [{ memoryId: "MEM-1", embeddingId: "EMB-1", score: 1, rank: 1, sourceRefs: ["SRC-1"] }];
  const ranked = await rankAuthorizedAgentMemoryEmbeddingsWithVectorIndex({ profileId: "EMB-PROFILE", profileVersion: 1 }, { rankBaseline: async () => baseline, settings: () => ({ enabled: false, configured: true }) });
  assert.equal(ranked[0].vectorIndexBackend, "postgresql-array-exact");
  assert.equal(ranked[0].vectorIndexFallbackReason, "pgvector-index-disabled");
});

test("Vector Index runtime applies the same minScore before live parity", async () => {
  const memories = [
    { id: "MEM-1", memoryType: "semantic", content: { claim: "palladium" }, sourceRefs: ["SRC-1"], trustLevel: "verified", informationCutoff: null, importance: 0.8 },
    { id: "MEM-2", memoryType: "semantic", content: { claim: "solvent" }, sourceRefs: ["SRC-2"], trustLevel: "verified", informationCutoff: null, importance: 0.4 }
  ];
  const sourceRecords = memories.map((memory, index) => ({ embeddingId: `EMB-${index + 1}`, memoryId: memory.id, memoryInputHash: memoryEmbeddingInputHash(memory), sourceRefsHash: `sha256:source-${index + 1}`, sourceRefs: memory.sourceRefs, vectorHash: `sha256:vector-${index + 1}`, dimensions: 3, vector: index === 0 ? [1, 0, 0] : [0, 1, 0], importance: memory.importance, invalidated: false }));
  const sourceSnapshot = buildVectorIndexSourceSnapshot({ embeddingProfileId: "EMB-PROFILE", embeddingProfileVersion: 1, dimensions: 3, records: sourceRecords });
  const derivative = { snapshotHash: "sha256:derivative", profileHash: "sha256:index-profile", sourceSnapshotHash: sourceSnapshot.sourceSnapshotHash, records: sourceRecords.map(({ vector, dimensions, invalidated, sourceRefs, importance, ...record }) => record) };
  const ranked = await rankAuthorizedAgentMemoryEmbeddingsWithVectorIndex({ profileId: "EMB-PROFILE", profileVersion: 1, queryVector: [1, 0, 0], context: {}, maxResults: 2, minScore: 0.5 }, {
    rankBaseline: async () => [{ memoryId: "MEM-1", embeddingId: "EMB-1", score: 1, rank: 1, sourceRefs: ["SRC-1"] }],
    settings: () => ({ enabled: true, configured: true, endpointHash: "sha256:endpoint" }),
    getDeployment: async () => ({ profile: { id: "VIDXP-1", profileHash: "sha256:index-profile", endpointHash: "sha256:endpoint", dimensions: 3 }, build: { id: "VIDXB-1", sourceSnapshotHash: sourceSnapshot.sourceSnapshotHash, derivativeSnapshotHash: derivative.snapshotHash }, parity: { id: "VIDXQ-1" } }),
    listSource: async () => sourceRecords,
    listMemories: async () => memories,
    adapter: { readSnapshot: async () => derivative, rankExact: async () => [{ embeddingId: "EMB-1", memoryId: "MEM-1", score: 1 }, { embeddingId: "EMB-2", memoryId: "MEM-2", score: 0 }] }
  });
  assert.deepEqual(ranked.map((item) => item.memoryId), ["MEM-1"]);
  assert.equal(ranked[0].vectorIndexBackend, "pgvector-exact");
});
