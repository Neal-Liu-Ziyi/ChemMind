import assert from "node:assert/strict";
import test from "node:test";
import { applyVerifiedQueryPlannerOutput, buildQueryPlannerContext, buildResearchQueryPlan, compactPublicSearchQuery, queryPlannerOutputSchema, verifyQueryPlannerOutput } from "../src/index.mjs";

const brief = {
  researchMode: "reaction-discovery",
  objective: "Determine whether bromobenzene and phenylboronic acid can form biphenyl under a source-grounded Suzuki transformation.",
  scope: ["Bromobenzene, phenylboronic acid and biphenyl are exact researcher-confirmed chemical identities", "Use public prior art"],
  successCriteria: ["Find direct or explicitly analogous evidence"]
};

test("Research Query Plan creates bounded review-only public, local and agentic queries", () => {
  const plan = buildResearchQueryPlan({ brief });
  assert.equal(plan.planVersion, "research-query-plan-v2");
  assert.equal(new Set(plan.queryCandidates.map((candidate) => candidate.query)).size, 3);
  assert.equal(plan.queryCandidates.length, 3);
  assert.ok(plan.queryCandidates.every((candidate) => candidate.networkAuthorized === false && candidate.query.length <= 500));
  assert.ok(plan.localQuery.length <= 200);
  assert.equal(plan.channels.find((channel) => channel.channel === "dense").policy, "literature-page-profile-required");
  assert.equal(plan.formalRecordWrite, false);
  assert.match(plan.planHash, /^sha256:/);
});

test("Compact public query removes mixed-language brief filler while preserving chemistry terms", () => {
  const query = compactPublicSearchQuery("判断 4-bromoanisole 与 phenylboronic acid 在 Suzuki 条件下能否得到 4-methoxybiphenyl; 基于公开文献寻找支持和反驳证据");
  assert.equal(query, "4-bromoanisole phenylboronic acid Suzuki 4-methoxybiphenyl");
});

test("Public queries omit provider names and researcher-confirmed SMILES encodings", () => {
  const query = compactPublicSearchQuery("ChemRxiv Google Scholar target 60 SMILES COc1ccc(Br)cc1 OB(O)c1ccccc1 4-bromoanisole phenylboronic acid Suzuki");
  assert.equal(query, "target 4-bromoanisole phenylboronic acid Suzuki");
});

test("Research Query Plan excludes workflow prose and provider names from public queries", () => {
  const plan = buildResearchQueryPlan({ brief: {
    ...brief,
    researchMode: "reaction-optimization",
    objective: "Evaluate whether 4-bromoanisole and phenylboronic acid can produce 4-methoxybiphenyl under Suzuki coupling conditions; identify publicly accessible literature, extract reported yields, and propose one ligand-only comparison experiment.",
    scope: ["Search scholarly sources prioritizing Google Scholar, Crossref and OpenAlex"]
  } });
  assert.equal(plan.publicQueryCandidate, "4-bromoanisole phenylboronic acid 4-methoxybiphenyl Suzuki direct precedent isolated yield");
  assert.equal(plan.localQuery, "4-bromoanisole OR phenylboronic OR acid OR 4-methoxybiphenyl OR Suzuki OR coupling");
  assert.doesNotMatch(plan.queryCandidates.map((candidate) => candidate.query).join(" "), /\b(?:evaluate|literature|scholar|crossref|openalex|propose)\b/i);
});

test("Research Query Plan uses an explicit synthetic fixture ID for isolated local retrieval", () => {
  const plan = buildResearchQueryPlan({ brief: {
    ...brief,
    objective: "Evaluate the synthetic Suzuki fixture SYN-SUZUKI-E2E-001 without mixing Program sources.",
    scope: ["Fixture ID SYN-SUZUKI-E2E-001 contains the exact test fields"]
  } });
  assert.equal(plan.localQuery, "SYN-SUZUKI-E2E-001");
});

test("Query Planner Model schema and Verifier preserve explicit chemistry terms and three strategies", () => {
  const output = {
    directQuery: "bromobenzene phenylboronic acid biphenyl Suzuki source-grounded direct precedent",
    analogQuery: "bromobenzene phenylboronic acid biphenyl Suzuki source-grounded related aryl bromide analog",
    negativeQuery: "bromobenzene phenylboronic acid biphenyl Suzuki source-grounded failed conversion side reactions",
    preservedTerms: ["bromobenzene", "phenylboronic", "acid", "biphenyl", "Suzuki"],
    noNewStructures: true,
    publicOnly: true
  };
  const checked = verifyQueryPlannerOutput(output, { brief });
  assert.equal(queryPlannerOutputSchema().name, "research_query_planner_v1");
  assert.equal(buildQueryPlannerContext({ brief }).outputRules.noNetworkAccess, true);
  assert.equal(checked.status, "passed");
  const plan = applyVerifiedQueryPlannerOutput({ deterministicPlan: buildResearchQueryPlan({ brief }), output: checked.output, verification: checked, modelRequestHash: "sha256:req", modelResponseHash: "sha256:res" });
  assert.equal(plan.queryPlanner.status, "passed");
  assert.equal(plan.queryCandidates.length, 3);
  assert.equal(plan.queryCandidates.every((candidate) => candidate.networkAuthorized === false), true);
});

test("Query Planner Verifier fails a model-invented structure and missing source term", () => {
  const checked = verifyQueryPlannerOutput({
    directQuery: "SMILES:CCO invented catalyst",
    analogQuery: "SMILES:CCO related analog",
    negativeQuery: "SMILES:CCO failed conversion",
    preservedTerms: [],
    noNewStructures: true,
    publicOnly: true
  }, { brief });
  assert.equal(checked.status, "failed");
  assert.ok(checked.findings.includes("EXPLICIT_TERM_LOSS"));
  assert.ok(checked.findings.includes("UNAUTHORIZED_STRUCTURE_TERM"));
});

test("Structure retrieval remains unavailable without an explicit SMILES or SMARTS query", () => {
  assert.equal(buildResearchQueryPlan({ brief }).channels.find((channel) => channel.channel === "structure").policy, "explicit-smiles-or-smarts-required");
  const structured = buildResearchQueryPlan({ brief: { ...brief, objective: `${brief.objective} SMILES:CCBr` } });
  assert.equal(structured.channels.find((channel) => channel.channel === "structure").policy, "eligible");
});
