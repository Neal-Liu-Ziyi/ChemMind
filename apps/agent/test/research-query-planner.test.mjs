import assert from "node:assert/strict";
import test from "node:test";
import { buildResearchQueryPlan } from "../src/index.mjs";

const brief = {
  researchMode: "reaction-discovery",
  objective: "Determine whether A and B can form C under a source-grounded transformation.",
  scope: ["A, B and C are exact researcher-confirmed chemical identities", "Use public prior art"],
  successCriteria: ["Find direct or explicitly analogous evidence"]
};

test("Research Query Plan creates bounded review-only public, local and agentic queries", () => {
  const plan = buildResearchQueryPlan({ brief });
  assert.equal(plan.planVersion, "research-query-plan-v1");
  assert.equal(plan.queryCandidates.length, 3);
  assert.ok(plan.queryCandidates.every((candidate) => candidate.networkAuthorized === false && candidate.query.length <= 500));
  assert.ok(plan.localQuery.length <= 200);
  assert.equal(plan.channels.find((channel) => channel.channel === "dense").policy, "literature-page-profile-required");
  assert.equal(plan.formalRecordWrite, false);
  assert.match(plan.planHash, /^sha256:/);
});

test("Structure retrieval remains unavailable without an explicit SMILES or SMARTS query", () => {
  assert.equal(buildResearchQueryPlan({ brief }).channels.find((channel) => channel.channel === "structure").policy, "explicit-smiles-or-smarts-required");
  const structured = buildResearchQueryPlan({ brief: { ...brief, objective: `${brief.objective} SMILES:CCBr` } });
  assert.equal(structured.channels.find((channel) => channel.channel === "structure").policy, "eligible");
});
