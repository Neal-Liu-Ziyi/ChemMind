import assert from "node:assert/strict";
import test from "node:test";
import { mergeMultiAgentFindings, verifyMultiAgentMerge } from "../src/index.mjs";

const tasks = [
  { taskId: "TASK-1", taskKey: "TASK-1", outputSchema: "team-literature-retrieval-v1" },
  { taskId: "TASK-2", taskKey: "TASK-2", outputSchema: "team-chemistry-extraction-v1" }
];
const planRecord = { id: "TSP-1", planHash: "sha256:plan", plan: { planHash: "sha256:plan", tasks }, tasks };

function returned(task, sourceRef) {
  return { id: `RET-${task.taskId}`, taskId: task.taskId, taskKey: task.taskKey, status: "completed", returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceSpanIds: [sourceRef], findings: [{ statement: "Bounded source-grounded result", sourceRefs: [sourceRef] }], unknowns: [], conflicts: [], returnHash: `sha256:${task.taskId}` };
}

test("Multi-Agent Merge Verifier accepts exact source-grounded Returns", () => {
  const returns = [returned(tasks[0], "LIT-1:p1"), returned(tasks[1], "LIT-1:p2")];
  const merge = mergeMultiAgentFindings({ plan: planRecord.plan, findings: returns.map((item) => ({ taskId: item.taskKey, sourceSpanIds: item.sourceSpanIds, claims: item.findings, unknowns: item.unknowns, conflicts: item.conflicts, status: item.status })) });
  const report = verifyMultiAgentMerge({ planRecord, returns, merge });
  assert.equal(report.status, "passed");
  assert.equal(report.classification, "correct");
  assert.ok(Object.values(report.gates).every(Boolean));
});

test("Multi-Agent Merge Verifier rejects authority, schema and provenance drift", () => {
  const returns = [returned(tasks[0], "LIT-1:p1"), { ...returned(tasks[1], "LIT-1:p2"), returnArtifact: { type: "wrong", schemaVersion: "wrong" }, findings: [{ statement: "Unsafe", sourceRefs: ["LIT-OUTSIDE:p9"], permissions: ["write"] }] }];
  const merge = mergeMultiAgentFindings({ plan: planRecord.plan, findings: returns.map((item) => ({ taskId: item.taskKey, sourceSpanIds: item.sourceSpanIds, claims: item.findings, unknowns: item.unknowns, conflicts: item.conflicts, status: item.status })) });
  const report = verifyMultiAgentMerge({ planRecord, returns, merge });
  assert.equal(report.status, "failed");
  assert.ok(report.findings.includes("TEAM_RETURN_SCHEMA_INVALID"));
  assert.ok(report.findings.includes("TEAM_CLAIM_SOURCE_PROVENANCE_INVALID"));
  assert.ok(report.findings.includes("TEAM_MERGE_AUTHORITY_EXPANSION"));
});
