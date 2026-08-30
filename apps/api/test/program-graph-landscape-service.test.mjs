import assert from "node:assert/strict";
import test from "node:test";
import { createProgramGraphLandscape } from "../src/services/program-graph-landscape-service.mjs";

const node = { id: "GN-1", programId: "PRG-1", projectId: "PRJ-1", entityType: "evidence", label: "Observed result", properties: {}, sourceRefs: ["EVD-1"], informationCutoff: null, status: "active", contentHash: "sha256:n1" };

test("Program Graph Landscape service builds and persists only independently verified candidates", async () => {
  let persisted;
  const result = await createProgramGraphLandscape("PRG-1", { projectIds: ["PRJ-1"], informationCutoff: "2026-08-30T00:00:00Z", reason: "Build Program inventory.", idempotencyKey: "summary-1", researcherConfirmed: true }, {
    listPrograms: async () => [{ id: "PRG-1", status: "active" }],
    loadSource: async () => ({ projects: [{ id: "PRJ-1" }], nodes: [node], edges: [] }),
    create: async (input) => { persisted = input; return { id: "PGLS-1", effectiveStatus: "awaiting-review", ...input }; }
  });
  assert.equal(result.effectiveStatus, "awaiting-review");
  assert.equal(persisted.verification.status, "passed");
  assert.equal(persisted.candidate.summary.formalLandscapeClaimsWritten, 0);
});

test("Program Graph Landscape service blocks archived Programs and empty Graph sources", async () => {
  const payload = { projectIds: ["PRJ-1"], informationCutoff: "2026-08-30T00:00:00Z", reason: "Build Program inventory.", idempotencyKey: "summary-2", researcherConfirmed: true };
  await assert.rejects(createProgramGraphLandscape("PRG-1", payload, { listPrograms: async () => [{ id: "PRG-1", status: "archived" }] }), /Archived/);
  await assert.rejects(createProgramGraphLandscape("PRG-1", payload, { listPrograms: async () => [{ id: "PRG-1", status: "active" }], loadSource: async () => ({ projects: [], nodes: [], edges: [] }) }), /at least one/);
});
