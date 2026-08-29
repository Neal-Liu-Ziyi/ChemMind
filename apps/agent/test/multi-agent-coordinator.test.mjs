import assert from "node:assert/strict";
import test from "node:test";
import { buildMultiAgentHandoff, mergeMultiAgentFindings, planMultiAgentTasks } from "../src/index.mjs";

const plan = planMultiAgentTasks({ runId: "RUN-MA-001", supervisorAgentId: "supervisor-001", objective: "Review literature and extract conditions.", sharedMemoryIds: ["MEM-1"], informationCutoff: "2026-08-29T00:00:00Z", workers: [
  { taskId: "TASK-RETRIEVAL", workerRole: "retrieval-worker", objective: "Find Source Spans.", inputRefs: ["BRF-1"], allowedTools: ["search-literature-v1"], outputSchema: "retrieval-return-v1", maxTokens: 1000, maxToolCalls: 2, maxDurationSeconds: 30, sharedMemoryIds: ["MEM-1"] },
  { taskId: "TASK-EXTRACT", workerRole: "chemistry-extractor", objective: "Extract documented conditions.", inputRefs: ["TASK-RETRIEVAL"], outputSchema: "reaction-extraction-v1", maxTokens: 1000, maxToolCalls: 1, maxDurationSeconds: 30 }
] });

test("Multi-Agent plan keeps formal roles, bounded workers and shared Memory allowlist", () => {
  assert.equal(plan.tasks.length, 2);
  assert.deepEqual(plan.tasks[0].sharedMemoryIds, ["MEM-1"]);
  assert.deepEqual(plan.tasks[1].sharedMemoryIds, []);
  assert.match(plan.planHash, /^sha256:/);
});

test("Handoff cannot transfer Memory outside the task allowlist", () => {
  const handoff = buildMultiAgentHandoff({ plan, task: plan.tasks[0], memoryIds: ["MEM-1", "MEM-SECRET"], sourceSpanIds: ["LIT:p1"], returnArtifact: { type: "retrieval-return", schemaVersion: "retrieval-return-v1" } });
  assert.deepEqual(handoff.memoryIds, ["MEM-1"]);
  assert.match(handoff.handoffHash, /^sha256:/);
});

test("Merge preserves per-worker findings and conflicts instead of flattening them", () => {
  const result = mergeMultiAgentFindings({ plan, findings: [{ taskId: "TASK-RETRIEVAL", sourceSpanIds: ["LIT:p1"], conflicts: ["two solvent values"] }, { taskId: "TASK-EXTRACT", sourceArtifactIds: ["ART-1"], unknowns: ["concentration"] }] });
  assert.equal(result.complete, true);
  assert.equal(result.conflicts.length, 1);
  assert.match(result.mergeHash, /^sha256:/);
});
