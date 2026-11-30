import test from 'node:test';
import assert from 'node:assert/strict';
import {callPriority, priorityTools} from '../services/mcp-analysis/lib/priority.mjs';
import {CONTINUOUS_DIMENSIONS, CONTINUOUS_VERSION, normalizeContinuousAssessment} from '../apps/api/src/services/recommendation-continuous.mjs';

const source = {id: 'S1', kind: 'full-text', title: 'Applicable evidence', text: 'Reported experimental and hazard-control information.'};
const candidate = {id: 'C1', name: 'Candidate one', canonicalSmiles: 'CCO', scoringTarget: {status: 'resolved', contextKey: 'fixed-A+B'}};
const price = {candidateId: 'C1', unitPrice: 100, currency: 'USD', unit: 'per-mmol', contextKey: 'fixed-A+B', packageCategory: 'laboratory-mass', sourceIds: ['S1']};
function input(value = 17.5) {
  return {candidate: structuredClone(candidate), sources: [structuredClone(source)], language: 'en',
    assessment: {dimensions: CONTINUOUS_DIMENSIONS.filter(d => d.key !== 'cost').map(d => ({
      key: d.key, basis: 'direct', reason: 'Applicable evidence supports this assessment.', sourceIds: ['S1'], assumptions: [], missing: [],
      criteria: d.criteria.map(c => ({key: c.key, score: value, reason: 'Applicable evidence supports this criterion.', sourceIds: ['S1']})),
    }))}, cost: {observedPrice: structuredClone(price), frozenPeers: [structuredClone(price), {...price, candidateId: 'C2', unitPrice: 300}]}};
}

test('priority rubric preserves the exact source rule and translates all labels and anchors', async () => {
  const zh = (await callPriority('priority_rubric', {language: 'zh'})).result;
  assert.deepEqual(zh.dimensions, CONTINUOUS_DIMENSIONS);
  assert.equal(zh.version, CONTINUOUS_VERSION);
  const en = (await callPriority('priority_rubric', {language: 'en'})).result;
  assert.equal(en.dimensions.length, 6);
  assert.ok(en.dimensions.every(d => d.weight === 1 / 6 && d.max === 100));
  assert.doesNotMatch(JSON.stringify(en), /[\u3400-\u9fff]/);
  for (let i = 0; i < en.dimensions.length; i++) {
    assert.deepEqual(en.dimensions[i].criteria.map(c => [c.key, c.max, c.anchors.map(a => a.score)]), zh.dimensions[i].criteria.map(c => [c.key, c.max, c.anchors.map(a => a.score)]));
  }
  assert.equal(priorityTools.length, 2);
});

test('continuous scores use six equal weights and the observed peer-median cost formula', async () => {
  const args = input(), {result, files} = await callPriority('priority_assess', args);
  const cost = result.dimensions.find(d => d.key === 'cost');
  assert.equal(cost.frozenPeerMedian, 200);
  assert.equal(cost.score, 100 / 1.5);
  assert.equal(result.score, 69.44);
  assert.deepEqual(result.range, [69.44, 69.44]);
  assert.equal(result.hasNonCostBasis, true);
  assert.equal(result.version, CONTINUOUS_VERSION);
  assert.match(result.inputHash, /^[a-f0-9]{64}$/);
  assert.equal(JSON.parse(files[0].text).score, result.score);
  const platform = normalizeContinuousAssessment(args.candidate, args.assessment, args.sources, {cost});
  assert.equal(result.score, platform.score);
  assert.deepEqual(result.range, platform.range);
  assert.doesNotMatch(JSON.stringify(result), /[\u3400-\u9fff]/);
});

test('missing criteria retain contribution bounds without zero imputation or renormalization', async () => {
  const args = input(); args.assessment.dimensions[0].criteria[0].score = null;
  const result = (await callPriority('priority_assess', args)).result;
  assert.equal(result.score, null);
  assert.deepEqual(result.dimensions[0].range, [52.5, 77.5]);
  assert.deepEqual(result.range, [66.53, 70.69]);
  const allMissing = (await callPriority('priority_assess', {candidate, assessment: {dimensions: []}, language: 'en'})).result;
  assert.equal(allMissing.hasNonCostBasis, false);
  assert.deepEqual(allMissing.range, [0, 100]);
  assert.doesNotMatch(JSON.stringify(allMissing), /[\u3400-\u9fff]/);
});

test('arbitrary dimension and total scores are rejected while legitimate criterion scores are accepted', async () => {
  const args = input(); args.assessment.score = 100;
  await assert.rejects(() => callPriority('priority_assess', args), /additional properties/);
  delete args.assessment.score; args.assessment.dimensions[0].score = 100;
  await assert.rejects(() => callPriority('priority_assess', args), /additional properties/);
  delete args.assessment.dimensions[0].score; args.assessment.dimensions[0].criteria[0].score = 25.1;
  await assert.rejects(() => callPriority('priority_assess', args), /must be/);
  args.assessment.dimensions[0].criteria[0].score = 12.75;
  assert.equal((await callPriority('priority_assess', args)).result.dimensions[0].score, 65.25);
});

test('hard conflicts and invalid structures remain excluded regardless of high scores', async () => {
  const args = input(25); args.assessment.hardConflict = true; args.assessment.conflictReason = 'Required equipment is unavailable.';
  assert.equal((await callPriority('priority_assess', args)).result.status, 'excluded');
  delete args.assessment.hardConflict; delete args.assessment.conflictReason; args.candidate.verification = {structure: 'invalid'};
  assert.equal((await callPriority('priority_assess', args)).result.executionStatus, 'blocked');
  delete args.candidate.verification;
  args.assessment.dimensions.find(d => d.key === 'safety').criteria.forEach(c => c.score = 0);
  assert.equal((await callPriority('priority_assess', args)).result.status, 'excluded');
});

test('incomparable, duplicate, stale or insufficient peer prices leave cost unknown', async () => {
  for (const mutate of [
    a => {a.cost.frozenPeers[1].contextKey = 'other-context';},
    a => {a.cost.frozenPeers[1].currency = 'CNY';},
    a => {a.cost.frozenPeers[1].packageCategory = 'bulk';},
    a => {a.cost.frozenPeers[1].candidateId = 'C1';},
    a => {a.cost.frozenPeers.pop();},
    a => {a.cost.frozenPeers[0].unitPrice = 50;},
    a => {a.cost.observedPrice.sourceIds = ['missing'];},
    a => {a.sources[0].available = false;},
  ]) {
    const args = input(); mutate(args);
    const cost = (await callPriority('priority_assess', args)).result.dimensions.find(d => d.key === 'cost');
    assert.equal(cost.score, null); assert.deepEqual(cost.range, [0, 100]);
    assert.ok(cost.missing.length);
  }
});

test('unresolved targets and missing evidence cannot be promoted to valid scores', async () => {
  const args = input(); args.candidate.scoringTarget.status = 'unresolved';
  assert.ok((await callPriority('priority_assess', args)).result.dimensions.every(d => d.score === null));
  args.candidate.scoringTarget.status = 'resolved'; args.sources = [];
  const result = (await callPriority('priority_assess', args)).result;
  assert.ok(result.dimensions.every(d => d.score === null));
  assert.equal(result.hasNonCostBasis, false);
});

test('unsupported keys, duplicate identifiers and undocumented hard conflicts are rejected', async () => {
  const args = input(); args.assessment.dimensions[0].criteria[0].key = 'invented';
  await assert.rejects(() => callPriority('priority_assess', args), /criterion key/);
  args.assessment.dimensions[0].criteria[0].key = 'reaction'; args.sources.push(source);
  await assert.rejects(() => callPriority('priority_assess', args), /unique/);
  args.sources.pop(); args.assessment.hardConflict = true;
  await assert.rejects(() => callPriority('priority_assess', args), /reason/);
});

test('scientific input mutations change the audit hash and source inputs are not modified', async () => {
  const args = input(), original = structuredClone(args);
  const first = (await callPriority('priority_assess', args)).result;
  assert.deepEqual(args, original);
  args.assessment.dimensions[0].criteria[0].score = 18;
  assert.notEqual((await callPriority('priority_assess', args)).result.inputHash, first.inputHash);
});
