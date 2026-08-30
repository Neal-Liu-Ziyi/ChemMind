import assert from "node:assert/strict";
import test from "node:test";
import { executeProductionTeamWorker } from "../src/services/agent-team-worker-service.mjs";

const run = { id: "RUN-1", projectId: "PRJ-1", programId: "PRG-1", stateVersion: 4, informationCutoff: "2026-08-30T00:00:00.000Z", budget: { maxTokens: 12000 }, componentVersions: { roleDefinitions: { "chemistry-extractor": 1 } }, proposedState: {}, verifiedState: { planApproved: true } };
const plan = { id: "TSP-1", planHash: "sha256:plan", supervisorAgentId: "supervisor-1" };

test("Production Team Retrieval Worker reuses the governed lexical Tool/Sandbox adapter", async () => {
  const task = { id: "TST-1", taskKey: "TASK-1", workerRole: "retrieval-worker", objective: "Suzuki palladium ligand yield", inputRefs: [], allowedTools: ["search-literature-v1", "get-source-span-v1"], allowedSkills: [], sharedMemoryIds: [], outputSchema: "team-literature-retrieval-v1", maxTokens: 500, maxToolCalls: 3, maxDurationSeconds: 30, sideEffectLevel: "read-only" };
  const result = await executeProductionTeamWorker({ plan, task, run, attemptNumber: 1 }, {
    executeLexical: async ({ branch }) => {
      assert.equal(branch.channel, "lexical");
      assert.equal(branch.queryText, task.objective);
      return { contextManifestId: "CTX-1", candidates: [{ id: "LIT-1:p1", score: 1, sourceRefs: ["LIT-1:p1"] }] };
    }
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.sourceSpanIds, ["LIT-1:p1"]);
  assert.deepEqual(result.claims[0].sourceRefs, ["LIT-1:p1"]);
  assert.equal(result.returnArtifact.type, task.outputSchema);
});

test("Production Team Chemistry Worker binds Context, no-network Sandbox and exact Source Spans", async () => {
  const task = { id: "TST-2", taskKey: "TASK-2", workerRole: "chemistry-extractor", objective: "Extract reported conditions", inputRefs: ["LIT-1:p1"], allowedTools: [], allowedSkills: [], sharedMemoryIds: [], outputSchema: "team-chemistry-extraction-v1", maxTokens: 500, maxToolCalls: 0, maxDurationSeconds: 30, sideEffectLevel: "draft-only" };
  const completed = [];
  const sandbox = { sandboxId: "SBX-1", root: "/tmp/team-worker-test", quota: { maxFileBytes: 200000, maxTotalBytes: 1000000, maxFiles: 20 } };
  const result = await executeProductionTeamWorker({ plan, task, run, attemptNumber: 1 }, {
    createStep: async () => {},
    completeStep: async (input) => { completed.push(input); },
    getBrief: async () => ({ briefId: "BRF-1", briefVersion: 1, researchMode: "reaction-optimization", objective: "Extract", scope: [], successCriteria: [], safetyBoundaries: [], informationCutoff: run.informationCutoff }),
    prepareMemory: async () => ({ manifest: { id: "MMF-1" }, memoryItems: [], systemProceduralMemory: [] }),
    persistContext: async (manifest) => ({ ...manifest, id: "CTX-1" }),
    sandboxProvider: { provision: async () => sandbox, writeTaskModule: async () => {}, destroy: async () => {} },
    processSandboxProvider: { execute: async () => ({ stdout: JSON.stringify({ runId: run.id, taskId: task.id, sourceSpanIds: task.inputRefs }) }) },
    registerSandbox: async () => {},
    destroySandbox: async () => {},
    readSource: async () => ({ sourceSpan: { documentId: "LIT-1", documentTitle: "Source", pageNumber: 1, textContent: "The palladium catalyst and ligand were used in THF with K2CO3 at 80 C for 2 h to afford the product in 82% yield." } })
  });
  assert.equal(result.status, "completed");
  assert.equal(result.contextManifestId, "CTX-1");
  assert.equal(result.claims[0].conditions.reportedYieldPercent, 82);
  assert.deepEqual(result.claims[0].sourceRefs, ["LIT-1:p1"]);
  assert.equal(completed[0].status, "completed");
});

test("Production Team Worker rejects unregistered Role/Schema contracts before execution", async () => {
  await assert.rejects(() => executeProductionTeamWorker({ plan, run, task: { id: "TST-X", taskKey: "TASK-X", workerRole: "verifier-auditor", objective: "Verify", inputRefs: [], allowedTools: [], allowedSkills: [], sharedMemoryIds: [], outputSchema: "unregistered", maxTokens: 500, maxToolCalls: 0, maxDurationSeconds: 30, sideEffectLevel: "read-only" } }), /No production Team Worker/);
});
