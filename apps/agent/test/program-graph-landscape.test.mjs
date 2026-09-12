import assert from "node:assert/strict";
import test from "node:test";
import { buildProgramGraphLandscape, verifyProgramGraphLandscape } from "../src/index.mjs";

const binding = { programId: "PRG-1", projectIds: ["PRJ-1", "PRJ-2"], informationCutoff: "2026-08-30T00:00:00.000Z" };
const nodes = [
  { id: "GN-1", programId: "PRG-1", projectId: "PRJ-1", entityType: "hypothesis", label: "Ligand effect", properties: { missingCondition: ["concentration"] }, sourceRefs: ["EVD-1"], informationCutoff: null, status: "active", contentHash: "sha256:n1" },
  { id: "GN-2", programId: "PRG-1", projectId: "PRJ-2", entityType: "evidence", label: "Observed lower yield", properties: { temperature: null }, sourceRefs: ["EVD-2"], informationCutoff: null, status: "active", contentHash: "sha256:n2" }
];
const edges = [{ id: "GE-1", programId: "PRG-1", projectId: "PRJ-2", sourceNodeId: "GN-2", targetNodeId: "GN-1", relationshipType: "contradicts", sourceRefs: ["EVD-2"], informationCutoff: null, status: "active", contentHash: "sha256:e1" }];

test("Program Graph Landscape preserves exact inventory, conflicts, unknowns and sources", () => {
  const candidate = buildProgramGraphLandscape({ ...binding, nodes, edges });
  assert.equal(candidate.summary.inferenceUsed, false);
  assert.equal(candidate.summary.conflicts.length, 1);
  assert.ok(candidate.summary.unknowns.includes("GN-2:temperature:unknown"));
  assert.deepEqual(candidate.summary.sourceRefs, ["EVD-1", "EVD-2"]);
  assert.equal(verifyProgramGraphLandscape({ candidate, ...binding, nodes, edges }).status, "passed");
});

test("Program Graph Landscape rejects Memory and cross-Project leakage", () => {
  assert.throws(() => buildProgramGraphLandscape({ ...binding, nodes: [...nodes, { ...nodes[0], id: "GN-M", entityType: "memory" }], edges }), /ineligible Node/);
  assert.throws(() => buildProgramGraphLandscape({ ...binding, nodes: [{ ...nodes[0], projectId: "PRJ-X" }, nodes[1]], edges }), /ineligible Node/);
  assert.throws(() => buildProgramGraphLandscape({ ...binding, nodes: [{ ...nodes[0], createdAt: "2026-08-31T00:00:00Z" }, nodes[1]], edges }), /ineligible Node/);
});

test("Program Graph Landscape Verifier detects removed conflict and authority expansion", () => {
  const candidate = buildProgramGraphLandscape({ ...binding, nodes, edges });
  const tampered = { ...candidate, summary: { ...candidate.summary, conflicts: [], inferenceUsed: true } };
  const verification = verifyProgramGraphLandscape({ candidate: tampered, ...binding, nodes, edges });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "PROGRAM_GRAPH_AUTHORITY_EXPANSION"));
  assert.ok(verification.findings.some((item) => item.code === "PROGRAM_GRAPH_CONFLICT_DROPPED"));
});
test('Program summaries retain planned targets and reject changed content even when old hashes are supplied',()=>{
 const target={...nodes[0],id:'TARGET',entityType:'reaction',label:'Planned synthesis',properties:{recordPurpose:'planned-target'},sourceRefs:['TARGET-NOTE']};
 const input={...binding,nodes:[...nodes,target],edges},candidate=buildProgramGraphLandscape(input);assert.equal(candidate.summary.plannedTargets.length,1);assert.equal(candidate.summary.plannedTargets[0].authority,'planned-target-not-observed');
 for(const summary of [{...candidate.summary,plannedTargets:[]},{...candidate.summary,inventory:[]},{...candidate.summary,relationships:[]}])assert.equal(verifyProgramGraphLandscape({...input,candidate:{...candidate,summary}}).status,'failed');
 assert.equal(verifyProgramGraphLandscape({...input,candidate:{...candidate,snapshot:{...candidate.snapshot,nodes:[]}}}).status,'failed');
 assert.equal(verifyProgramGraphLandscape({...input,candidate:{...candidate,summary:undefined}}).status,'failed');
});
