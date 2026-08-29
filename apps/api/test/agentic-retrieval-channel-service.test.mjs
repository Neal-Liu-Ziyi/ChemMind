import assert from "node:assert/strict";
import test from "node:test";
import { assertAgenticChannelAvailability, executeAgenticDenseBranch, executeAgenticGraphBranch, executeAgenticRetrievalBranch, executeAgenticStructureBranch, parseStructureQuery } from "../src/services/agentic-retrieval-channel-service.mjs";

const run = { id: "RUN-CHANNEL-001", projectId: "PRJ-CHANNEL-001", programId: "PRG-CHANNEL-001", informationCutoff: "2026-08-29T00:00:00.000Z" };
const branch = { branchId: "BR-01", channel: "graph", workerRole: "retrieval-worker", queryText: "palladium conditions" };
const plan = { planHash: "sha256:plan" };
const planRecord = { id: "ARP-CHANNEL-001", agentId: "retrieval-supervisor-001" };

test("Graph Agentic channel returns source-grounded bounded observations", async () => {
  const result = await executeAgenticGraphBranch({ plan, planRecord, branch, run, queryGraph: async (input) => {
    assert.equal(input.runId, run.id);
    assert.equal(input.roleId, "retrieval-worker");
    return { nodes: [{ id: "GN-1", sourceRefs: ["LIT:p1"] }], edges: [{ id: "GE-1", sourceRefs: ["LIT:p1"] }] };
  } });
  assert.equal(result.observations[0].coverage, 1);
  assert.deepEqual(result.observations[0].sourceRefs, ["LIT:p1"]);
  assert.equal(result.observations[0].returnArtifact.type, "graph-retrieval-return-v1");
});

test("Agentic channel adapter fails closed for channels without a production adapter", async () => {
  await assert.rejects(() => executeAgenticRetrievalBranch({ plan, planRecord, branch: { ...branch, channel: "unknown" }, run }), (error) => error.code === "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED");
});

test("Structure Agentic channel ranks explicit SMILES and strips Morgan fingerprints", async () => {
  const result = await executeAgenticStructureBranch({ plan, planRecord, branch: { ...branch, channel: "structure", workerRole: "chemistry-extractor", queryText: "Find similar substrate SMILES: Brc1ccccc1", maxToolCalls: 3 }, run, dependencies: {
    listCandidates: async () => [{ id: "CMP-1", canonicalSmiles: "Brc1ccccc1", morganFingerprint: "1010", sourceRefs: ["EVD-1"] }, { id: "CMP-2", canonicalSmiles: "CCO", morganFingerprint: "1000", sourceRefs: ["EVD-2"] }],
    encodeMolecule: async () => ({ status: "validated", morganFingerprint: "1010" })
  } });
  assert.equal(result.candidates[0].id, "CMP-1");
  assert.equal(Object.hasOwn(result.candidates[0], "morganFingerprint"), false);
  assert.deepEqual(result.observations[0].sourceRefs, ["EVD-1", "EVD-2"]);
});

test("Structure Agentic preflight requires explicit SMILES or SMARTS", async () => {
  assert.deepEqual(parseStructureQuery("similarity SMILES: CCO"), { type: "smiles", value: "CCO" });
  await assert.rejects(() => assertAgenticChannelAvailability({ channels: ["structure"], branches: [{ channel: "structure", queryText: "find a similar molecule" }] }), (error) => error.code === "STRUCTURE_QUERY_REQUIRED");
});

test("Dense Agentic channel requires the exact approved Profile and strips vectors from return", async () => {
  const digest = "a".repeat(64);
  const result = await executeAgenticDenseBranch({ plan, planRecord, branch: { ...branch, channel: "dense", maxToolCalls: 3 }, run, dependencies: {
    getApprovedProfile: async () => ({ profile: { id: "PROFILE-1", version: 1, modelRef: "qwen3-embedding:0.6b", dimensions: 3, configuration: { modelDigest: digest } }, approval: { modelDigest: digest } }),
    settings: { baseUrl: "http://127.0.0.1:11434", origin: "http://127.0.0.1:11434", model: "qwen3-embedding:0.6b", dimensions: 3 },
    adapter: { inspectModel: async () => ({ digest }), embed: async () => ({ vectors: [[1, 0, 0]], promptEvalCount: 4 }) },
    rank: async () => [{ memoryId: "MEM-1", embeddingId: "MEMB-1", score: 0.9, sourceRefs: ["EVD-1"], vector: [1, 0, 0] }]
  } });
  assert.deepEqual(result.observations[0].sourceRefs, ["EVD-1"]);
  assert.equal(Object.hasOwn(result.candidates[0], "vector"), false);
});

test("Dense preflight fails before concurrency when the Profile is not approved", async () => {
  const previous = process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS;
  process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = "true";
  try {
    await assert.rejects(() => assertAgenticChannelAvailability(["dense"], { getApprovedProfile: async () => { const error = new Error("not approved"); error.code = "EMBEDDING_PROFILE_NOT_APPROVED"; throw error; } }), (error) => error.code === "EMBEDDING_PROFILE_NOT_APPROVED");
  } finally {
    if (previous == null) delete process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS;
    else process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = previous;
  }
});
