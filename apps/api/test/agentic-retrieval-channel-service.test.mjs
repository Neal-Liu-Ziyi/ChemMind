import assert from "node:assert/strict";
import test from "node:test";
import { executeAgenticGraphBranch, executeAgenticRetrievalBranch } from "../src/services/agentic-retrieval-channel-service.mjs";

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
  await assert.rejects(() => executeAgenticRetrievalBranch({ plan, planRecord, branch: { ...branch, channel: "lexical" }, run }), (error) => error.code === "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED");
});
