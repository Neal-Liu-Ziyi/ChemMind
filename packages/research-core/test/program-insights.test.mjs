import assert from "node:assert/strict";
import test from "node:test";
import {
  assertOpportunityTransition,
  buildOpportunityOriginSnapshot
} from "../src/program-insights.mjs";

test("Opportunity review transitions move forward through researcher gates", () => {
  assert.doesNotThrow(() => assertOpportunityTransition("draft", "under-review"));
  assert.doesNotThrow(() => assertOpportunityTransition("under-review", "prioritized"));
  assert.throws(
    () => assertOpportunityTransition("prioritized", "draft"),
    /cannot move/
  );
  assert.throws(
    () => assertOpportunityTransition("promoted-to-project", "closed"),
    /cannot move/
  );
});

test("Project promotion snapshots the Opportunity, Evidence references, and boundary", () => {
  const snapshot = buildOpportunityOriginSnapshot({
    promotedAt: "2026-08-21T00:00:00.000Z",
    opportunity: {
      id: "OPP-1",
      title: "Test transferability",
      researchQuestion: "Does the reported effect transfer?",
      rationale: "The Landscape identifies an unresolved gap.",
      sourceClaimId: "LCL-1",
      sourceClaimTitle: "Transferability gap",
      sourceClaimStatement: "Only one reaction context is represented."
    },
    evidenceLinks: [{
      evidenceId: "EVD-1",
      evidenceTitle: "Reported comparison",
      evidenceProjectId: "PRJ-1",
      relationship: "supporting",
      rationale: "The source covers one context."
    }],
    project: {
      name: "Transferability study",
      objective: "Test a second context.",
      constraints: ["One changed context"],
      successCriteria: ["Matched comparison"],
      budgetNotes: "Researcher approved",
      safetyConstraints: ["Human review"],
      stopConditions: ["Gap resolved"]
    }
  });
  assert.equal(snapshot.opportunity.id, "OPP-1");
  assert.equal(snapshot.evidenceLinks[0].evidenceId, "EVD-1");
  assert.deepEqual(snapshot.projectBoundary.constraints, ["One changed context"]);
});
