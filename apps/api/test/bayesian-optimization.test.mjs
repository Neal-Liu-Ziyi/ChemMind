import test from 'node:test';
import assert from 'node:assert/strict';
import {digest} from '../src/services/mcp-policy.mjs';
import {optimizationCatalogue, prepareOptimization, runPlatformOptimization, prepareOptimizationFeedback, optimizationFiles, optimizationCurveSvg} from '../src/services/bayesian-optimization.mjs';

const row = (id, value, extra = {}) => ({schemaVersion: 'chemistry-final-v1', recordId: id, identity: `azide:PL14:${id}`, experimentId: `PL14-W${id}`, family: 'azide', sourceFile: 'fixture.xlsx', sourceHash: 'fixture-source', sourceSheet: 'Sheet1', sourceRow: Number(id) + 1, yieldCell: `B${Number(id) + 1}`, section: 'azide:52', plate: 'PL14', yieldStatus: 'recorded', yieldPercent: value, yieldRaw: String(value), yieldUnit: 'percent', yieldMethod: 'NMR', duplicateStatus: '', substrate1Raw: 'CC', substrate1Smiles: 'CC', substrate2Raw: 'CO', substrate2Smiles: 'CO', substrate3Raw: '', substrate3Smiles: '', solvent: 'DCE', ligand: 'L1', catalyst: 'Cat1', temperature: '', time: '', ...extra});
const fixtureRows = () => [row('1', 0), row('2', 40, {solvent: 'THF'}), row('3', 60, {ligand: 'L2'}), row('4', 80, {solvent: 'THF', ligand: 'L2'})];
const dataset = (data = fixtureRows()) => ({id: 'DATA-fixture', name: 'Private laboratory source', data, sha256: digest(data), provenance: {kind: 'experimental-results', schemaVersion: 'chemistry-final-v1', fileHash: 'fixture-source'}});
const parameters = (data, extra = {}) => ({groupId: optimizationCatalogue(data).groups[0].id, mode: 'recommend', candidates: [{id: 'next-1', values: {solvent: 'EA', ligand: 'L1'}}], ...extra});

test('optimization cohorts preserve zero and source scope; mismatched yields and source identities are excluded', () => {
  const d = dataset([...fixtureRows(), row('5', 55, {plate: 'PL15'}), row('6', 66, {section: 'different-section'}), row('7', 77, {yieldMethod: 'isolated'}), row('8', 88, {substrate2Raw: 'CN', substrate2Smiles: 'CN'}), row('9', null, {yieldStatus: 'needs-review', yieldRaw: 'uncertain'}), row('10', 50, {duplicateStatus: 'identity-needs-review'}), row('11', 30, {substrate2Raw: 'not-parseable', substrate2Smiles: ''})]);
  const catalogue = optimizationCatalogue(d), group = catalogue.groups.find(item => item.count === 4);
  assert.equal(catalogue.groups.length, 5);
  assert.equal(group.yieldMethod, 'NMR');
  assert.deepEqual(group.rows.map(item => item.value), [0, 40, 60, 80]);
  assert.deepEqual(group.rows[0].source, {sheet: 'Sheet1', row: 2, yieldCell: 'B2'});
  assert.deepEqual(group.factors.map(item => item.name), ['solvent', 'ligand']);
  assert.deepEqual(group.fixedConditions, {catalyst: 'Cat1'});
  assert.equal(group.excluded.length, 2);
  assert.equal(catalogue.excluded.length, 1);
  assert.ok(group.warnings.some(message => /time/.test(message)));
  assert.throws(() => optimizationCatalogue({...d, sha256: 'changed'}), /hash/);
  assert.throws(() => prepareOptimization(d, {...parameters(d), groupId: 'another-dataset'}), /does not belong/);
});

test('every varying recorded condition is represented and partially missing values are never no-reagent categories', () => {
  const d = dataset(fixtureRows().map((item, index) => ({...item, temperature: index < 2 ? '20' : '40', base: index === 0 ? '' : 'TEA'})));
  const group = optimizationCatalogue(d).groups[0];
  assert.deepEqual(group.factors.map(item => item.name), ['solvent', 'ligand', 'temperature']);
  assert.equal(group.factors.find(item => item.name === 'temperature').type, 'numeric');
  assert.equal(group.rows.length, 3);
  assert.match(group.excluded[0].reason, /Missing recorded condition values: base/);
  assert.throws(() => prepareOptimization(d, {...parameters(d), factors: ['solvent', 'ligand']}), /All varying recorded conditions/);
  assert.throws(() => prepareOptimization(d, parameters(d)), /exactly these factors/);
  const prepared = prepareOptimization(d, parameters(d, {candidates: [{id: 'next', values: {solvent: 'EA', ligand: 'L1', temperature: 30}}]}));
  assert.deepEqual(prepared.coreInput.observations.map(item => item.values.temperature), [20, 40, 40]);
});

test('duplicate identities and duplicate encoded conditions do not inflate training or select the better response', () => {
  const repeatedIdentity = dataset([...fixtureRows(), row('5', 95, {identity: 'azide:PL14:1', solvent: 'EA'})]);
  const identityGroup = optimizationCatalogue(repeatedIdentity).groups[0];
  assert.equal(identityGroup.count, 3);
  assert.equal(identityGroup.excluded.filter(item => /Duplicate experiment identity/.test(item.reason)).length, 2);
  const repeatedCondition = dataset([...fixtureRows(), row('5', 99)]);
  const conditionGroup = optimizationCatalogue(repeatedCondition).groups[0];
  assert.deepEqual(conditionGroup.rows.map(item => item.value), [40, 60, 80]);
  assert.equal(conditionGroup.excluded.filter(item => /same encoded conditions/.test(item.reason)).length, 2);
});

test('candidate input forbids hidden targets, factor omissions, duplicate IDs and implicit candidate generation', () => {
  const d = dataset();
  assert.throws(() => prepareOptimization(d, {groupId: parameters(d).groupId, mode: 'recommend'}), /explicit candidate list/);
  assert.throws(() => prepareOptimization(d, parameters(d, {candidates: [{id: 'x', values: {solvent: 'EA', ligand: 'L1'}, value: 100}]})), /yields cannot be supplied/);
  assert.throws(() => prepareOptimization(d, parameters(d, {candidates: [{id: 'x', values: {solvent: 'EA', ligand: 'L1', yield: 100}}]})), /exactly these factors/);
  assert.throws(() => prepareOptimization(d, parameters(d, {candidates: [{id: 'x', values: {solvent: 'EA', ligand: 'L1'}}, {id: 'x', values: {solvent: 'EA', ligand: 'L2'}}]})), /IDs must be unique/);
  assert.throws(() => prepareOptimization(d, parameters(d, {mode: 'replay'})), /does not accept a new candidate list/);
  assert.deepEqual(prepareOptimization(d, parameters(d, {candidates: []})).coreInput.candidates, []);
  assert.equal(prepareOptimization(d, parameters(d)).metadata.sourceRecordIds.length, 4);
});

test('real GP execution preserves source binding, omits measured candidates and handles exhausted pools', async () => {
  const d = dataset(), p = parameters(d, {candidates: [{id: 'known', values: {solvent: 'DCE', ligand: 'L1'}}, {id: 'next-1', values: {solvent: 'EA', ligand: 'L1'}}]});
  const prepared = prepareOptimization(d, p), result = await runPlatformOptimization(d, p, prepared);
  assert.deepEqual(result.recommendations.map(item => item.id), ['next-1']);
  assert.equal(result.datasetHash, d.sha256);
  assert.equal(result.sourceGroupHash, prepared.metadata.sourceGroupHash);
  assert.equal(result.yieldMethod, 'NMR');
  assert.ok(Number.isFinite(result.recommendations[0].predictedMean));
  assert.ok(result.recommendations[0].predictedStd >= 0);
  assert.ok(result.excluded.some(item => item.id === 'known'));
  await assert.rejects(runPlatformOptimization(d, {...p, exploration: 1}, prepared), /changed after submission/);
  const exhausted = parameters(d, {candidates: []}), empty = await runPlatformOptimization(d, exhausted, prepareOptimization(d, exhausted));
  assert.deepEqual(empty.recommendations, []);
});

function recommendationTask(d, extra = {}) {
  const p = parameters(d), prepared = prepareOptimization(d, p);
  return {id: 'TASK-test', status: 'completed', input: {kind: 'optimization', datasetId: d.id, datasetHash: d.sha256, parameters: p}, result: {...prepared.metadata, recommendations: [{id: 'next-1', values: {solvent: 'EA', ligand: 'L1'}, predictedMean: 50, predictedStd: 10, expectedImprovement: 1, rank: 1}]}, ...extra};
}
const feedback = extra => ({taskId: 'TASK-test', confirmedConditions: true, measurements: [{candidateId: 'next-1', experimentId: 'NEW-W1', yieldPercent: 0}], ...extra});

test('measured feedback creates a deterministic new dataset while preserving all source rows and provenance', () => {
  const d = dataset(), original = structuredClone(d), task = recommendationTask(d), result = prepareOptimizationFeedback(d, task, feedback());
  assert.deepEqual(d, original);
  assert.equal(result.rows.length, 5);
  assert.deepEqual(result.rows.slice(0, 4), d.data);
  assert.equal(result.addedCount, 1);
  const appended = result.rows[4];
  assert.equal(appended.yieldPercent, 0);
  assert.equal(appended.yieldStatus, 'recorded');
  assert.equal(appended.solvent, 'EA');
  assert.equal(appended.catalyst, 'Cat1');
  assert.equal(appended.optimizationTaskId, task.id);
  assert.equal(appended.sourceHash, result.provenance.feedbackHash);
  assert.equal(appended.productSmiles, '');
  assert.equal(appended.yieldMethod, 'NMR');
  assert.equal(result.provenance.parentDatasetId, d.id);
  assert.equal(result.provenance.parentDatasetHash, d.sha256);
  assert.notEqual(result.provenance.fileHash, d.provenance.fileHash);
  assert.deepEqual(prepareOptimizationFeedback(d, task, feedback()), result);
  const next = dataset(result.rows);
  assert.equal(optimizationCatalogue(next).groups[0].count, 5);
});

test('feedback rejects cross-dataset, replay, unconfirmed, unselected, repeated and incompatible measurements', () => {
  const d = dataset(), task = recommendationTask(d);
  assert.throws(() => prepareOptimizationFeedback(d, {...task, input: {...task.input, datasetId: 'other'}}, feedback()), /exact dataset/);
  assert.throws(() => prepareOptimizationFeedback(d, {...task, input: {...task.input, parameters: {...task.input.parameters, mode: 'replay'}}}, feedback()), /completed recommendation/);
  assert.throws(() => prepareOptimizationFeedback(d, task, feedback({confirmedConditions: false})), /Confirm/);
  assert.throws(() => prepareOptimizationFeedback(d, task, feedback({measurements: [{candidateId: 'not-selected', experimentId: 'NEW', yieldPercent: 30}]})), /distinct recommendation/);
  assert.throws(() => prepareOptimizationFeedback(d, task, feedback({measurements: [{candidateId: 'next-1', experimentId: 'PL14-W1', yieldPercent: 30}]})), /distinct experiment ID/);
  assert.throws(() => prepareOptimizationFeedback(d, task, feedback({measurements: [{candidateId: 'next-1', experimentId: 'NEW', yieldPercent: 101}]})), /0 to 100/);
  assert.throws(() => prepareOptimizationFeedback(d, task, feedback({measurements: [{candidateId: 'next-1', experimentId: 'NEW', yieldPercent: 30, yieldMethod: 'isolated'}]})), /cohort measurement method/);
  const unknown = dataset(fixtureRows().map(item => ({...item, yieldMethod: 'source-unspecified'})));
  assert.throws(() => prepareOptimizationFeedback(unknown, recommendationTask(unknown), feedback()), /explicitly select/);
  const explicit = prepareOptimizationFeedback(unknown, recommendationTask(unknown), feedback({measurements: [{candidateId: 'next-1', experimentId: 'NEW', yieldPercent: 30, yieldMethod: 'source-unspecified'}]}));
  assert.equal(explicit.rows.at(-1).yieldMethod, 'source-unspecified');
});

test('separate partial feedback submissions accumulate prior measurements without overwriting or duplicating them', () => {
  const d = dataset(), task = recommendationTask(d);
  task.result.recommendations.push({id: 'next-2', values: {solvent: 'EA', ligand: 'L2'}, predictedMean: 60, predictedStd: 8, expectedImprovement: 2, rank: 2});
  const first = prepareOptimizationFeedback(d, task, feedback());
  const firstSaved = {...first, id: 'DATA-feedback-A', data: first.rows, sha256: digest(first.rows)};
  const secondPayload = feedback({measurements: [{candidateId: 'next-2', experimentId: 'NEW-W2', yieldPercent: 25}]});
  const second = prepareOptimizationFeedback(d, task, secondPayload, [firstSaved]);
  assert.equal(second.rows.length, 6);
  assert.deepEqual(second.rows.slice(0, 5), first.rows);
  assert.equal(second.addedCount, 1);
  assert.equal(second.provenance.feedbackCount, 2);
  assert.equal(second.provenance.parentDatasetId, d.id);
  const secondSaved = {...second, id: 'DATA-feedback-B', data: second.rows, sha256: digest(second.rows)};
  const repeat = prepareOptimizationFeedback(d, task, secondPayload, [firstSaved, secondSaved]);
  assert.equal(repeat.addedCount, 0);
  assert.deepEqual(repeat.rows, second.rows);
  assert.equal(repeat.provenance.feedbackHash, second.provenance.feedbackHash);
  assert.equal(repeat.submissionHash, second.submissionHash);
  const conflicting = feedback({measurements: [{candidateId: 'next-1', experimentId: 'NEW-W1', yieldPercent: 10}]});
  assert.throws(() => prepareOptimizationFeedback(d, task, conflicting, [firstSaved, secondSaved]), /different confirmed measurement/);
  assert.throws(() => prepareOptimizationFeedback(d, task, feedback({measurements: [{candidateId: 'next-2', experimentId: 'NEW-W1', yieldPercent: 25}]}), [firstSaved]), /already recorded for another candidate/);
});

test('optimization exports retain traces, source metadata and safe labels using English Arial figures', () => {
  const result = {mode: 'replay', groupLabel: '<script>unsafe</script>', datasetHash: 'saved-hash', recommendations: [], replay: {traces: [{seed: 0, method: 'gp-ei', query: 1, id: '=formula', value: 40, best: 40, phase: 'initial'}], summary: [{method: 'gp-ei', runs: 1, reachedBestCount: 1, censoredCount: 0, queriesToBest: {median: 1}, bestAtBudget: {median: 40}}], curves: [{method: 'gp-ei', query: 1, median: 40, q25: 40, q75: 40}]}};
  const files = optimizationFiles(result);
  assert.equal(files.length, 5);
  assert.match(files.find(file => file.name === 'bayesian-optimization.json').text, /saved-hash/);
  assert.match(files.find(file => file.name === 'replay-traces.csv').text, /'=formula/);
  const svg = optimizationCurveSvg(result);
  assert.match(svg, /Arial/);
  assert.match(svg, /Retrospective condition-selection replay/);
  assert.match(svg, /&lt;script&gt;/);
  assert.doesNotMatch(svg, /<script>|NaN|Infinity/);
});

test('persistent optimization preserves project scope, task bindings, artifact bytes and idempotent feedback versions', {skip: process.env.RUN_CHAT_DATABASE_TESTS !== '1', timeout: 120000}, async t => {
  const {default: pg} = await import('pg');
  const databaseName = `auto_r_bo_test_${Date.now()}`, serverUrl = process.env.TEST_DATABASE_SERVER_URL || 'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
  const admin = new pg.Pool({connectionString: serverUrl});
  await admin.query(`CREATE DATABASE ${databaseName}`);
  const url = new URL(serverUrl); url.pathname = `/${databaseName}`; process.env.DATABASE_URL = url.href;
  const db = await import('../src/repositories/database.mjs');
  t.after(async () => { await db.closeDatabase(); await admin.query(`DROP DATABASE ${databaseName}`); await admin.end(); });
  assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, databaseName);
  await (await import('../src/repositories/research-state-repository.mjs')).initializeResearchRepository();
  const research = await import('../src/services/research-service.mjs'), repo = await import('../src/repositories/mcp-repository.mjs'), service = await import('../src/services/mcp-service.mjs'), protocol = await import('../src/services/mcp-server.mjs');
  const principal = {id: 'admin:optimization-test', admin: true}, p = (await research.createResearchProject({name: 'Optimization fixture'})).project, q = (await research.createResearchProject({name: 'Different project'})).project;
  const original = dataset(), imported = await repo.addExperimentalDataset(principal, p.id, {name: original.name, rows: original.data, provenance: original.provenance}), stored = await repo.dataset(principal, p.id, imported.id);
  const params = parameters(stored), task = await service.submitAnalysis(principal, p.id, {kind: 'optimization', datasetId: stored.id, parameters: params, requestKey: 'recommend-once'});
  const again = await service.submitAnalysis(principal, p.id, {kind: 'optimization', datasetId: stored.id, parameters: params, requestKey: 'recommend-once'});
  assert.equal(task.id, again.id);
  await assert.rejects(service.submitAnalysis(principal, p.id, {kind: 'optimization', datasetId: stored.id, parameters: {...params, exploration: 1}, requestKey: 'recommend-once'}), /不同参数/);
  await assert.rejects(service.submitAnalysis(principal, q.id, {kind: 'optimization', datasetId: stored.id, parameters: params, requestKey: 'wrong-project'}), /不属于/);
  const reader = {id: 'reader', scopes: ['read'], project_ids: [p.id]};
  assert.equal((await protocol.invokePlatformTool(reader, 'list_optimization_groups', {projectId: p.id, datasetId: stored.id})).groups[0].count, 4);
  await assert.rejects(protocol.invokePlatformTool(reader, 'submit_analysis', {projectId: p.id, kind: 'optimization', datasetId: stored.id, parameters: params, requestKey: 'not-authorized'}), /写入权限/);
  await service.executeMcpTask(await repo.claim());
  const done = await repo.task(principal, p.id, task.id);
  assert.equal(done.status, 'completed', done.error);
  assert.equal(done.result.datasetHash, stored.sha256);
  assert.deepEqual(done.result.recommendations.map(item => item.id), ['next-1']);
  assert.equal(done.input.parameters.candidates, undefined);
  assert.equal(done.input.parameters.candidateCount, 1);
  assert.equal(done.input.optimizationBinding.coreInput, undefined);
  assert.equal(done.input.optimizationBinding.metadata, undefined);
  assert.equal(done.result.sourceRows, undefined);
  assert.equal(done.result.sourceRecordIds, undefined);
  assert.equal(done.result.sourceRecordCount, 4);
  const artifact = await repo.artifact(principal, p.id, done.result.artifacts.find(item => item.name === 'recommended-conditions.csv').id);
  assert.match(artifact.contents.toString(), /next-1/);
  assert.equal(digest(artifact.contents), artifact.sha256);
  const payload = feedback({taskId: task.id, requestKey: 'measure-once'});
  await assert.rejects(service.recordOptimizationFeedback(principal, q.id, stored.id, payload), /不属于/);
  const [a, b] = await Promise.all([service.recordOptimizationFeedback(principal, p.id, stored.id, payload), service.recordOptimizationFeedback(principal, p.id, stored.id, payload)]);
  assert.equal(a.dataset.id, b.dataset.id);
  assert.equal(a.addedCount, 1);
  assert.equal((await repo.dataset(principal, p.id, stored.id)).data.length, 4);
  const updated = await repo.dataset(principal, p.id, a.dataset.id);
  assert.equal(updated.data.length, 5);
  assert.equal(optimizationCatalogue(updated).groups[0].count, 5);
  const newKey = {...payload, requestKey: 'same-content-new-key'};
  const reused = await service.recordOptimizationFeedback(principal, p.id, stored.id, newKey);
  assert.equal(reused.dataset.id, a.dataset.id);
  assert.equal(reused.addedCount, 0);
  await assert.rejects(service.recordOptimizationFeedback(principal, p.id, stored.id, {...newKey, measurements: [{candidateId: 'next-1', experimentId: 'NEW-W1', yieldPercent: 75}]}), /different measurements/);
  await assert.rejects(service.recordOptimizationFeedback(principal, p.id, stored.id, {...payload, measurements: [{candidateId: 'next-1', experimentId: 'NEW-W1', yieldPercent: 75}]}), /different measurements/);
  const replayParams = {groupId: params.groupId, mode: 'replay', initialSize: 2, repeats: 2, budget: 4};
  const replay = await service.submitAnalysis(principal, p.id, {kind: 'optimization', datasetId: stored.id, parameters: replayParams, requestKey: 'replay-once'});
  await service.executeMcpTask(await repo.claim());
  const replayDone = await repo.task(principal, p.id, replay.id);
  assert.equal(replayDone.status, 'completed', replayDone.error);
  assert.equal(replayDone.result.replay.summary.length, 4);
  assert.equal(replayDone.result.replay.traces, undefined);
  assert.equal(replayDone.result.replay.traceCount, 32);
  assert.equal(replayDone.result.artifacts.length, 5);
  const fullReplayArtifact = await repo.artifact(principal, p.id, replayDone.result.artifacts.find(item => item.name === 'bayesian-optimization.json').id);
  assert.equal(JSON.parse(fullReplayArtifact.contents.toString()).replay.traces.length, 32);
  const savedTask = (await db.query('SELECT input,result FROM mcp_tasks WHERE id=$1', [task.id])).rows[0];
  assert.equal(savedTask.input.parameters.candidates.length, 1);
  assert.equal(savedTask.input.optimizationBinding.coreInput.observations.length, 4);
  assert.equal(savedTask.result.sourceRows.length, 4);
  const {Readable} = await import('node:stream'), {handleMcpRoutes} = await import('../src/routes/mcp-routes.mjs');
  const request = Readable.from([]); request.method = 'GET'; request.headers = {};
  let responseStatus, responseBody;
  const response = {writeHead(status) { responseStatus = status; }, end(body) { responseBody = JSON.parse(body); }};
  const handled = await handleMcpRoutes(request, response, new URL(`http://localhost/api/mcp/projects/${p.id}/experiments/${stored.id}/optimization`), {username: 'optimization-test'});
  assert.equal(handled, true);
  assert.equal(responseStatus, 200);
  assert.equal(responseBody.groups[0].count, 4);
  assert.ok((await repo.artifacts(principal, p.id)).length >= 7);
});
