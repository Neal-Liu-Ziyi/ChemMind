import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  approveCandidate,
  computeCandidateScore,
  generateCandidates,
  registerApprovedProposalExperiment,
  recordExperimentResult,
  stateMetrics
} from "../src/research-engine.mjs";

async function seed() {
  return JSON.parse(await readFile(new URL("../../../data/fixtures/seed.json", import.meta.url), "utf8"));
}

test("candidate score is bounded and weighted", () => {
  assert.equal(computeCandidateScore({
    informationGain: 100,
    feasibility: 100,
    novelty: 100,
    evidenceStrength: 100,
    safety: 100,
    costEfficiency: 100
  }), 100);
  assert.equal(computeCandidateScore({}), 0);
});

test("generation creates complementary ranked candidates", async () => {
  const initial = await seed();
  const next = generateCandidates(initial);
  assert.equal(initial.candidates.length, 0, "input state remains immutable");
  assert.equal(next.candidates.length, 3);
  assert.deepEqual(
    new Set(next.candidates.map((item) => item.category)).size,
    3
  );
  assert.ok(next.candidates.every((item) => item.score >= 0 && item.score <= 100));
  assert.ok(next.candidates.every((item) => item.informationCutoff === item.createdAt));
});
test('unknown confidence is not converted into a numeric score or a confidence-ranked experiment',async()=>{
 const initial=await seed();initial.hypotheses[0].confidence=null;
 assert.throws(()=>generateCandidates(initial),/unassessed hypotheses/);
 const generated=generateCandidates(await seed()),candidate=generated.candidates[0],approved=approveCandidate(generated,candidate.id);
 approved.hypotheses.find(h=>h.id===candidate.hypothesisId).confidence=null;
 const next=recordExperimentResult(approved,approved.experiments[0].id,{submissionKey:'unknown-confidence',hypothesisOutcome:'contradicted',summary:'Synthetic counter-observation',evidenceConfidence:0.8,researcherConfirmed:true,reaction:{title:'Synthetic reaction',outcome:'inconclusive',yieldPercent:null,observedAt:'2026-08-22T01:00:00.000Z',availableToSystemAt:'2026-08-22T02:00:00.000Z',components:[]}},{resultId:'RES-UNKNOWN',evidenceId:'EVD-UNKNOWN',reactionId:'RXN-UNKNOWN',completedAt:'2026-08-22T03:00:00.000Z'});
 const h=next.hypotheses.find(h=>h.id===candidate.hypothesisId);assert.equal(h.confidence,null);assert.equal(h.status,'weakened');
});
test('inconclusive legacy feedback does not invent a change in confidence or status',async()=>{
 const generated=generateCandidates(await seed()),candidate=generated.candidates[0],approved=approveCandidate(generated,candidate.id),h=approved.hypotheses.find(h=>h.id===candidate.hypothesisId);h.confidence=0.9;h.status='active';
 const next=recordExperimentResult(approved,approved.experiments[0].id,{submissionKey:'no-change',hypothesisOutcome:'inconclusive',summary:'Insufficient measurement',evidenceConfidence:0.5,researcherConfirmed:true,reaction:{title:'Synthetic observation',outcome:'unknown',yieldPercent:null,observedAt:'2026-08-22T01:00:00.000Z',availableToSystemAt:'2026-08-22T02:00:00.000Z',components:[]}},{resultId:'RES-INC',evidenceId:'EVD-INC',reactionId:'RXN-INC'});
 const unchanged=next.hypotheses.find(x=>x.id===h.id);assert.equal(unchanged.confidence,0.9);assert.equal(unchanged.status,'active');
});

test("retired hypotheses are excluded from candidate generation", async () => {
  const initial = await seed();
  const retiredId = initial.hypotheses[0].id;
  initial.hypotheses[0].status = "retired";
  const next = generateCandidates(initial);

  assert.ok(next.candidates.every((item) => item.hypothesisId !== retiredId));
  assert.ok(next.candidates.every((item) => !item.differentiates.includes(retiredId)));
});

test("approving a candidate creates a human-gated experiment", async () => {
  const generated = generateCandidates(await seed());
  const candidate = generated.candidates[0];
  const approved = approveCandidate(generated, candidate.id);
  assert.equal(approved.candidates[0].status, "approved");
  assert.ok(approved.candidates.slice(1).every((item) => item.status === "deferred"));
  assert.equal(approved.experiments.length, 1);
  assert.equal(approved.experiments[0].status, "awaiting-result");
  assert.equal(approved.experiments[0].hypothesisId, candidate.hypothesisId);
  assert.equal(approved.experiments[0].informationCutoff, candidate.informationCutoff);
  assert.ok(approved.events.some((item) => item.type === "human-approval"));
});

test("approved V2 Proposal creates only a researcher-executed Experiment plan", async () => {
  const initial = await seed();
  const hypothesis = initial.hypotheses.find((item) => item.status !== "retired");
  const next = registerApprovedProposalExperiment(initial, {
    candidateId: "CAN-V2-1",
    experimentId: "EXP-V2-1",
    hypothesisId: hypothesis.id,
    proposalCandidateId: "CAND-V2-1",
    proposalCandidateVersionId: "CVER-V2-1",
    proposal: {
      objective: "Compare one ligand",
      rationale: "Discriminate the active Hypothesis.",
      proposalHash: "sha256:proposal",
      executionAuthority: "researcher-only",
      formalRecordWritten: false,
      sourceSpanIds: ["LIT:p1"],
      safetyBoundaries: ["researcher-only"],
      stopConditions: ["one comparison"],
      experiment: { change: { variable: "ligand", baselineValue: "L0", testValue: "L1" }, fixedVariables: { temperature: 80 }, controls: ["no-ligand"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase" }
    }
  });
  assert.equal(next.experiments.at(-1).status, "awaiting-result");
  assert.equal(next.experiments.at(-1).protocol.executionAuthority, "researcher-only");
  assert.equal(next.experiments.at(-1).protocol.proposalCandidateVersionId, "CVER-V2-1");
  assert.equal(initial.experiments.length, 0);
});

test("multiple approved V2 Proposals can wait for researcher-recorded results", async () => {
  const initial = await seed();
  const hypothesis = initial.hypotheses.find((item) => item.status !== "retired");
  const proposal = {
    objective: "Compare one ligand", rationale: "Discriminate the active Hypothesis.", proposalHash: "sha256:proposal-1",
    executionAuthority: "researcher-only", formalRecordWritten: false, safetyBoundaries: [], stopConditions: [],
    experiment: { change: { variable: "ligand", baselineValue: "L0", testValue: "L1" }, fixedVariables: {}, controls: [], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase" }
  };
  const first = registerApprovedProposalExperiment(initial, { candidateId: "CAN-V2-1", experimentId: "EXP-V2-1", hypothesisId: hypothesis.id, proposalCandidateId: "CAND-V2-1", proposalCandidateVersionId: "CVER-V2-1", proposal });
  const second = registerApprovedProposalExperiment(first, { candidateId: "CAN-V2-2", experimentId: "EXP-V2-2", hypothesisId: hypothesis.id, proposalCandidateId: "CAND-V2-2", proposalCandidateVersionId: "CVER-V2-2", proposal: { ...proposal, proposalHash: "sha256:proposal-2" } });
  assert.equal(second.experiments.filter((item) => item.status === "awaiting-result").length, 2);
});

test("confirmed feedback creates traceable Evidence and Reaction identities", async () => {
  const generated = generateCandidates(await seed());
  const candidate = generated.candidates[0];
  const before = generated.hypotheses.find((item) => item.id === candidate.hypothesisId).confidence;
  const approved = approveCandidate(generated, candidate.id);
  const experiment = approved.experiments[0];
  const completed = recordExperimentResult(approved, experiment.id, {
    submissionKey: "submit-1",
    hypothesisOutcome: "contradicted",
    summary: "The experiment produced no target signal.",
    evidenceConfidence: 0.9,
    researcherConfirmed: true,
    reaction: {
      title: "Target signal comparison",
      outcome: "failure",
      yieldPercent: 0,
      observedAt: "2026-08-22T01:00:00.000Z",
      availableToSystemAt: "2026-08-22T02:00:00.000Z",
      components: []
    }
  }, {
    resultId: "RES-1",
    evidenceId: "EVD-RESULT-1",
    reactionId: "RXN-RESULT-1",
    completedAt: "2026-08-22T03:00:00.000Z"
  });
  const after = completed.hypotheses.find((item) => item.id === candidate.hypothesisId);

  assert.ok(after.confidence < before);
  assert.equal(completed.evidence.at(-1).type, "failure");
  assert.equal(completed.evidence.at(-1).immutable, true);
  assert.equal(completed.experiments[0].result.reactionId, "RXN-RESULT-1");
  assert.equal(completed.events.at(-1).type, "experiment-feedback-recorded");
  assert.equal(completed.project.cycle, approved.project.cycle + 1);
});

test("metrics expose review and result queue state", async () => {
  const generated = generateCandidates(await seed());
  const approved = approveCandidate(generated, generated.candidates[0].id);
  const metrics = stateMetrics(approved);
  assert.equal(metrics.openCandidateCount, 0);
  assert.equal(metrics.awaitingResultCount, 1);
  assert.equal(metrics.reactionCount, 0);
});
