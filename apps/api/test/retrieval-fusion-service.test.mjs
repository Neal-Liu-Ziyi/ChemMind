import assert from "node:assert/strict";
import test from "node:test";
import { fuseRunRetrieval } from "../src/services/retrieval-fusion-service.mjs";

const run = {
  id: "RUN-FUSION-001",
  projectId: "PRJ-FUSION-001",
  programId: "PRG-FUSION-001",
  status: "planned",
  verifiedState: { planApproved: true },
  informationCutoff: "2026-08-29T00:00:00.000Z"
};

test("Run-scoped Fusion combines scope-verified channels and preserves source refs", async () => {
  const result = await fuseRunRetrieval("RUN-FUSION-001", { queryText: "palladium ligand yield", channels: ["lexical", "graph"] }, {
    getRun: async () => ({ run }),
    lexicalRetriever: async () => ({ scopeVerified: true, candidates: [{ memoryId: "MEM-1", rank: 1, score: 1, sourceRefs: ["LIT:p1"], authorized: true, lifecycleEligible: true, cutoffEligible: true }] }),
    graphRetriever: async () => ({ scopeVerified: true, candidates: [{ nodeId: "MEM-1", rank: 1, score: 1, sourceRefs: ["LIT:p1", "REL:1"], authorized: true, lifecycleEligible: true, cutoffEligible: true }] })
  });
  assert.deepEqual(result.channels, ["lexical", "graph"]);
  assert.equal(result.candidates[0].memoryId, "MEM-1");
  assert.deepEqual(result.candidates[0].sourceRefs, ["LIT:p1", "REL:1"]);
  assert.equal(result.channelCandidateCounts.graph, 1);
  assert.match(result.queryHash, /^sha256:/);
});

test("Run-scoped Fusion fails closed when a channel is not scope verified", async () => {
  await assert.rejects(() => fuseRunRetrieval("RUN-FUSION-001", { queryText: "mechanism", channels: ["graph"] }, {
    getRun: async () => ({ run }),
    graphRetriever: async () => ({ scopeVerified: false, candidates: [] })
  }), (error) => error.code === "RETRIEVAL_FUSION_CHANNEL_NOT_VERIFIED");
});

test("Run-scoped Fusion does not silently substitute a missing dense adapter", async () => {
  await assert.rejects(() => fuseRunRetrieval("RUN-FUSION-001", { queryText: "structure", channels: ["dense"] }, {
    getRun: async () => ({ run })
  }), (error) => error.code === "RETRIEVAL_FUSION_ADAPTER_NOT_CONNECTED");
});
