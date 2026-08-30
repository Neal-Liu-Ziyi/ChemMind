import assert from "node:assert/strict";
import test from "node:test";
import { createRetrievedAgentMemoryManifest, matchesMemoryManifestRetrievalRequest, memoryRetrievalQueryHash } from "../src/services/memory-manifest-retrieval-service.mjs";

const memory = (id, text) => ({ id, scopeType: "run-shared", memoryType: "semantic", content: { text }, sourceRefs: [`EVD-${id}`], trustLevel: "verified", effectiveStatus: "active", importance: 0.7, confidence: 0.8, createdAt: "2026-08-30T00:00:00Z" });
const baseInput = { runId: "RUN-1", agentId: "retrieval-worker-001", roleId: "retrieval-worker", purpose: "literature-retrieval-context", queryText: "palladium ligand yield", softTokenBudget: 1200, hardTokenLimit: 3000, maxItems: 20, relationshipTokenBudget: 600, idempotencyKey: "manifest-1" };
const run = { run: { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", informationCutoff: "2026-08-30T00:00:00.000Z" } };

test("dense-disabled Manifest selection records lexical fallback without raw query", async () => {
  let persisted;
  await createRetrievedAgentMemoryManifest(baseInput, {
    getRun: async () => run,
    listCandidates: async () => ({ candidates: [memory("MEM-1", "palladium ligand yield"), memory("MEM-2", "unrelated")], relationships: [] }),
    flags: { denseSelection: false, embeddings: false },
    createManifest: async (input) => { persisted = input; return input; }
  });
  assert.equal(persisted.retrievalSelection.mode, "lexical");
  assert.equal(persisted.retrievalSelection.denseFallbackReason, "dense-selection-disabled");
  assert.equal(JSON.stringify(persisted.retrievalSelection).includes(baseInput.queryText), false);
  assert.equal("queryText" in persisted, false);
});

test("approved local Profile enables dense-hybrid Manifest selection", async () => {
  let persisted;
  const digest = `sha256:${"a".repeat(64)}`;
  await createRetrievedAgentMemoryManifest(baseInput, {
    getRun: async () => run,
    listCandidates: async () => ({ candidates: [memory("MEM-1", "palladium ligand yield"), memory("MEM-2", "ligand screen")], relationships: [] }),
    flags: { denseSelection: true, embeddings: true },
    getApprovedProfile: async () => ({ profile: { id: "EMBP-1", version: 1, modelRef: "qwen3-embedding:0.6b", dimensions: 3, configuration: { modelDigest: digest } }, approval: { id: "EMBA-1", modelDigest: digest, evaluationId: "EMBE-1", evaluationHash: "sha256:evaluation" }, evaluationSet: { id: "EMSET-1" } }),
    settings: { baseUrl: "http://127.0.0.1:11434", origin: "http://127.0.0.1:11434", model: "qwen3-embedding:0.6b", dimensions: 3 },
    inspectedModel: { digest },
    embed: async () => ({ vectors: [[1, 0, 0]] }),
    rank: async () => [{ memoryId: "MEM-2", embeddingId: "EMB-2", rank: 1, score: 0.9, sourceRefs: ["EVD-MEM-2"] }],
    createManifest: async (input) => { persisted = input; return input; }
  });
  assert.equal(persisted.retrievalSelection.mode, "dense-hybrid");
  assert.equal(persisted.retrievalSelection.profile.approvalId, "EMBA-1");
  assert.equal(persisted.retrievalSelection.profile.evaluationSetId, "EMSET-1");
  assert.ok(persisted.retrievalSelection.ranking.some((item) => item.channels.includes("dense")));
});

test("approved Profile digest drift blocks Manifest instead of falling back", async () => {
  const digest = `sha256:${"a".repeat(64)}`;
  await assert.rejects(createRetrievedAgentMemoryManifest(baseInput, {
    getRun: async () => run,
    listCandidates: async () => ({ candidates: [memory("MEM-1", "palladium")], relationships: [] }),
    flags: { denseSelection: true, embeddings: true },
    getApprovedProfile: async () => ({ profile: { id: "EMBP-1", version: 1, modelRef: "qwen3-embedding:0.6b", dimensions: 3, configuration: { modelDigest: digest } }, approval: { id: "EMBA-1", modelDigest: digest }, evaluationSet: { id: "EMSET-1" } }),
    settings: { model: "qwen3-embedding:0.6b", dimensions: 3 },
    inspectedModel: { digest: `sha256:${"b".repeat(64)}` },
    createManifest: async () => { throw new Error("must not persist"); }
  }), (error) => error.code === "EMBEDDING_PROFILE_STALE");
});

test("approved Profile without a passing held-out Set remains lexical-only", async () => {
  let persisted;
  await createRetrievedAgentMemoryManifest(baseInput, {
    getRun: async () => run,
    listCandidates: async () => ({ candidates: [memory("MEM-1", "palladium ligand yield")], relationships: [] }),
    flags: { denseSelection: true, embeddings: true },
    getApprovedProfile: async () => { const error = new Error("held-out Set required"); error.code = "EMBEDDING_DEPLOYMENT_EVALUATION_SET_REQUIRED"; throw error; },
    createManifest: async (input) => { persisted = input; return input; }
  });
  assert.equal(persisted.retrievalSelection.mode, "lexical");
  assert.equal(persisted.retrievalSelection.denseFallbackReason, "held-out-set-not-passed");
});

test("Manifest replay requires the exact retrieval query hash", () => {
  const manifest = { runStateVersion: 4, agentId: "A", roleId: "retrieval-worker", purpose: "P", retrievalSelection: { queryHash: memoryRetrievalQueryHash("palladium ligand") } };
  assert.equal(matchesMemoryManifestRetrievalRequest(manifest, { runStateVersion: 4, agentId: "A", roleId: "retrieval-worker", purpose: "P", queryText: "palladium ligand" }), true);
  assert.equal(matchesMemoryManifestRetrievalRequest(manifest, { runStateVersion: 4, agentId: "A", roleId: "retrieval-worker", purpose: "P", queryText: "different query" }), false);
});
