import assert from "node:assert/strict";
import test from "node:test";
import { analyzeExperimentResult, buildExperimentProposal, buildProjectExperimentProposal, verifyExperimentProposal, verifyResultAnalysis } from "../src/index.mjs";
import {experimentDesignFixture} from '../../../tests/helpers/experiment-design-fixture.mjs';

const proposal = buildExperimentProposal({ runId: "RUN-SCI-001", hypothesisArtifactId: "ART-HYP-1", hypothesisStatement: "Ligand L1 may improve yield.", objective: "Test ligand effect on yield.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { substrate: "S1", catalystLoading: "1 mol%" }, controls: ["no-ligand"], measurement: "isolated yield", expectedOutcome: "Yield increases by at least 10 percentage points.", falsifyingOutcome: "Yield is unchanged or lower.", rationale: "This isolates the ligand variable identified by cited Evidence.", sourceSpanIds: ["LIT:p1"], safetyBoundaries: ["Researcher performs experiment outside Auto R."], stopConditions: ["Stop after one matched comparison."] });

test("Experiment Proposal states what to run and why without execution authority", () => {
  assert.equal(proposal.experiment.change.variable, "ligand");
  assert.equal(proposal.executionAuthority, "researcher-only");
  assert.equal(proposal.formalRecordWritten, false);
  assert.match(proposal.proposalHash, /^sha256:/);
  assert.equal(verifyExperimentProposal(proposal).status, "passed");
  assert.throws(() => buildExperimentProposal({ runId: "RUN-SCI-001", hypothesisArtifactId: "ART-HYP-1", hypothesisStatement: "test", objective: "test", variable: "ligand", baselineValue: "L1", testValue: "L1", measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "test", sourceSpanIds: ["LIT:p1"] }), /differ/);
});
test('project proposals bind formal versions without claiming approval of an Agent Run',()=>{
 const p=buildProjectExperimentProposal({projectId:'P',reviewId:'REVIEW',hypotheses:[{id:'H1',version:1,statement:'Explanation one'},{id:'H2',version:2,statement:'Explanation two'}],sourceRecordIds:['EVD-1'],objective:'Discriminate the explanations',researchMode:'mechanism',experiment:experimentDesignFixture()});
 assert.equal(p.proposalVersion,'experiment-proposal-v2');assert.equal(p.runId,undefined);assert.equal(verifyExperimentProposal(p).status,'passed');assert.equal(p.executionAuthority,'researcher-only');
 const altered=structuredClone(p);altered.experiment.design.runs[0].replicates=2;assert.ok(verifyExperimentProposal(altered).findings.some(f=>f.code==='PROPOSAL_HASH_MISMATCH'));
});

test("Result Analysis compares observed and expected values and proposes a bounded next action", () => {
  const matched = analyzeExperimentResult({ runId: proposal.runId, proposalCandidateId: "CAND-PROP-1", proposal, experimentResultId: "EXR-1", observedOutcome: "completed", observedValue: 82, expectedValue: 80, tolerance: 5, sourceRecordIds: ["EVD-1", "RXN-1"] });
  assert.equal(matched.classification, "matches-expectation");
  assert.equal(matched.hypothesisImpact, "strengthen");
  assert.match(matched.nextAction, /Replicate/);
  assert.equal(verifyResultAnalysis(matched).status, "passed");
  const contradicted = analyzeExperimentResult({ runId: proposal.runId, proposalCandidateId: "CAND-PROP-1", proposal, experimentResultId: "EXR-2", observedOutcome: "completed", observedValue: 50, expectedValue: 80, tolerance: 5, sourceRecordIds: ["EVD-2"] });
  assert.equal(contradicted.classification, "contradicts-expectation");
  assert.equal(contradicted.hypothesisImpact, "weaken");
});
