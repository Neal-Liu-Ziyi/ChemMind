import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import pg from 'pg';

const python = process.env.AUTO_R_PYTHON_EXECUTABLE || DEFAULT_PYTHON_EXECUTABLE;

// A generated workbook exercises the same import path as an uploaded grouped
// table, but contains only fictional solvents and simple fixture structures.
function fixtureWorkbook() {
  const script = `import base64,importlib.util,io,sys
from openpyxl import Workbook
s=importlib.util.spec_from_file_location('grouped',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
b=Workbook();b.remove(b.active)
for name in m.TABLE_SHEETS:
 w=b.create_sheet(name);w.append([name]);w.append(['Synthetic integration fixture']);w.append(m.HEADERS)
r=b.create_sheet('原字段');r.append(['原字段']);r.append(['Synthetic source cells']);r.append(m.RAW_HEADERS)
for i,(solvent,ligand,yield_value) in enumerate([('Solvent-A','L1',0),('Solvent-A','L2',.2),('Solvent-B','L1',.4),('Solvent-B','L2',.6)]):
 source_row=53+i;experiment='CFC1-PL14-W'+str(i+1)
 values=['AZ3-fixture',4,'磺酰叠氮 · 三组分',experiment,solvent,'Fixture-Cat',ligand,None,None,'blue',None,'rt',24,yield_value,'粗核磁','CC','CN','C=C',.02,.05,None,None,.005,.25,None,'Sheet1',source_row,'磺酰叠氮产率总结新1.xlsx','Synthetic fixture only']
 b['同原料条件'].append(values)
 for col,heading,value in [('A','No.',experiment),('L','NMR-Yield',yield_value)]:r.append(['磺酰叠氮 · 三组分',experiment,'Sheet1',source_row,col+str(source_row),heading,value,'磺酰叠氮产率总结新1.xlsx'])
raw=io.BytesIO();b.save(raw);print(base64.b64encode(raw.getvalue()).decode())`;
  return {
    filename: 'bayesian-synthetic-fixture.xlsx',
    base64: execFileSync(python, ['-I', '-B', '-c', script, fileURLToPath(new URL('../services/document-parser/grouped_experimental_workbook.py', import.meta.url))], {encoding: 'utf8'}).trim(),
  };
}

test('Bayesian optimization persists scoped runs, replay artifacts and immutable zero-yield feedback',
  {skip: process.env.RUN_CHAT_DATABASE_TESTS !== '1', timeout: 120000}, async t => {
    const dbName = `auto_r_bo_test_${crypto.randomBytes(8).toString('hex')}`;
    assert.match(dbName, /^auto_r_bo_test_[a-f0-9]{16}$/);
    const serverUrl = process.env.TEST_DATABASE_SERVER_URL || 'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
    const admin = new pg.Pool({connectionString: serverUrl, connectionTimeoutMillis: 5000});
    const previousDatabase = process.env.DATABASE_URL;
    const previousPython = process.env.AUTO_R_PYTHON_EXECUTABLE;
    let db, server, created = false;
    t.after(async () => {
      if (server) await new Promise(resolve => server.close(resolve));
      if (db) await db.closeDatabase();
      if (created) await admin.query(`DROP DATABASE ${dbName}`);
      await admin.end();
      if (previousDatabase === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousDatabase;
      if (previousPython === undefined) delete process.env.AUTO_R_PYTHON_EXECUTABLE; else process.env.AUTO_R_PYTHON_EXECUTABLE = previousPython;
    });
    await admin.query(`CREATE DATABASE ${dbName}`);
    created = true;
    const url = new URL(serverUrl);
    url.pathname = '/' + dbName;
    process.env.DATABASE_URL = url.href;
    process.env.AUTO_R_PYTHON_EXECUTABLE = python;
    // Repository imports must follow the isolated DATABASE_URL assignment.
    db = await import('../apps/api/src/repositories/database.mjs');
    assert.equal((await db.query('SELECT current_database() name')).rows[0].name, dbName);
    await (await import('../apps/api/src/repositories/research-state-repository.mjs')).initializeResearchRepository();
    const research = await import('../apps/api/src/services/research-service.mjs');
    const repo = await import('../apps/api/src/repositories/mcp-repository.mjs');
    const service = await import('../apps/api/src/services/mcp-service.mjs');
    const {handleMcpRoutes} = await import('../apps/api/src/routes/mcp-routes.mjs');
    const {digest} = await import('../apps/api/src/services/mcp-policy.mjs');
    const principal = {id: 'admin:bo-integration', admin: true};
    const project = (await research.createResearchProject({name: 'BO synthetic integration'})).project;
    const other = (await research.createResearchProject({name: 'BO other project'})).project;
    server = http.createServer((req, res) => {
      void handleMcpRoutes(req, res, new URL(req.url, 'http://localhost'), {username: 'bo-integration'})
        .then(handled => { if (!handled) { res.writeHead(404); res.end(); } })
        .catch(error => { res.writeHead(500); res.end(JSON.stringify({error: error.message})); });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/mcp/projects`;
    async function call(path, body, status = 200) {
      const response = await fetch(`${base}/${path}`, body === undefined ? {} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    }
    async function complete(task) {
      const claimed = await repo.claim();
      assert.equal(claimed?.id, task.id);
      await service.executeMcpTask(claimed);
      const done = await repo.task(principal, project.id, task.id);
      assert.equal(done.status, 'completed', done.error);
      return done;
    }

    const input = fixtureWorkbook();
    const imported = await call(`${project.id}/experiments/import`, input);
    assert.equal(imported.report.totalRows, 4);
    assert.equal(imported.report.includedRows, 4);
    assert.equal(imported.dataset.rows, 4);
    const importedAgain = await call(`${project.id}/experiments/import`, input);
    assert.equal(importedAgain.dataset.id, imported.dataset.id);
    assert.equal(importedAgain.task.id, imported.task.id);
    await complete(imported.task);
    const datasetId = imported.dataset.id;
    const original = await repo.dataset(principal, project.id, datasetId);
    const originalData = structuredClone(original.data);
    assert.equal(original.provenance.schemaVersion, 'chemistry-grouped-v1');
    assert.equal(original.data[0].yieldPercent, 0);
    const catalogue = await call(`${project.id}/experiments/${datasetId}/optimization`);
    assert.equal(catalogue.groups.length, 1);
    const group = catalogue.groups[0];
    assert.equal(group.count, 4);
    assert.deepEqual(group.blockers, []);
    assert.deepEqual(group.factors.map(factor => factor.name).sort(), ['ligand', 'solvent']);
    await call(`${other.id}/experiments/${datasetId}/optimization`, undefined, 404);
    await assert.rejects(service.submitAnalysis({id: 'read-only', project_ids: [project.id], scopes: ['read']}, project.id, {}), error => error.status === 403);
    await assert.rejects(repo.dataset({id: 'scoped', project_ids: [project.id], scopes: ['read', 'write']}, other.id, datasetId), error => error.status === 403);

    const candidates = [
      {id: 'candidate-c1', values: {solvent: 'Solvent-C', ligand: 'L1'}},
      {id: 'candidate-c2', values: {solvent: 'Solvent-C', ligand: 'L2'}},
    ];
    const recommendationInput = {kind: 'optimization', datasetId, requestKey: 'bo-recommend-one', parameters: {groupId: group.id, mode: 'recommend', candidates, batchSize: 2}};
    const submitted = await call(`${project.id}/tasks`, recommendationInput);
    assert.equal((await call(`${project.id}/tasks`, recommendationInput)).id, submitted.id);
    await call(`${project.id}/tasks`, {...recommendationInput, parameters: {...recommendationInput.parameters, exploration: 1}}, 409);
    await call(`${other.id}/tasks`, {...recommendationInput, requestKey: 'wrong-project'}, 404);
    const done = await complete(submitted);
    assert.equal(done.result.mode, 'recommend');
    assert.equal(done.result.verification.scientificConclusion, 'untested-recommendations');
    assert.equal(done.result.datasetHash, original.sha256);
    assert.equal(done.result.recommendations.length, 2);
    assert.deepEqual(new Set(done.result.recommendations.map(row => row.id)), new Set(candidates.map(row => row.id)));
    assert.deepEqual(done.result.artifacts.map(row => row.name), ['bayesian-optimization.json', 'recommended-conditions.csv']);
    const saved = await repo.artifact(principal, project.id, done.result.artifacts[0].id);
    const savedResult = JSON.parse(saved.contents.toString());
    assert.equal(savedResult.bindingHash, done.result.bindingHash);
    assert.deepEqual(savedResult.recommendations, done.result.recommendations);
    assert.equal(saved.sha256, digest(saved.contents));
    await assert.rejects(repo.artifact(principal, other.id, saved.id), error => error.status === 404);
    await assert.rejects(repo.task(principal, other.id, done.id), error => error.status === 404);

    const replayTask = await call(`${project.id}/tasks`, {kind: 'optimization', datasetId, requestKey: 'bo-replay-one', parameters: {groupId: group.id, mode: 'replay', initialSize: 2, repeats: 3, budget: 4, seed: 0}});
    const replay = await complete(replayTask);
    assert.equal(replay.result.verification.scientificConclusion, 'retrospective-replay');
    assert.equal(replay.result.replay.traceCount, 4 * 4 * 3);
    assert.equal(replay.result.replay.traces, undefined);
    assert.deepEqual(replay.result.artifacts.map(row => row.name), ['bayesian-optimization.json', 'replay-traces.csv', 'replay-summary.csv', 'replay-curves.csv', 'replay-curves.svg']);
    const replayJson = await repo.artifact(principal, project.id, replay.result.artifacts[0].id);
    assert.equal(JSON.parse(replayJson.contents.toString()).replay.traces.length, 4 * 4 * 3);
    const replayCsv = await repo.artifact(principal, project.id, replay.result.artifacts[1].id);
    assert.equal(replayCsv.contents.toString().trim().split(/\r?\n/).length, 1 + 4 * 4 * 3);
    const curve = await repo.artifact(principal, project.id, replay.result.artifacts.at(-1).id);
    assert.match(curve.contents.toString(), /Retrospective condition-selection replay/);
    assert.match(curve.contents.toString(), /Arial/);

    const feedbackPath = `${project.id}/experiments/${datasetId}/optimization/feedback`;
    const feedbackAInput = {taskId: done.id, requestKey: 'bo-feedback-A', confirmedConditions: true,
      measurements: [{candidateId: 'candidate-c1', experimentId: 'BO-NEW-1', yieldPercent: 0, yieldMethod: 'NMR'}]};
    const feedbackBInput = {taskId: done.id, requestKey: 'bo-feedback-B', confirmedConditions: true,
      measurements: [{candidateId: 'candidate-c2', experimentId: 'BO-NEW-2', yieldPercent: 25, yieldMethod: 'NMR'}]};
    await call(`${other.id}/experiments/${datasetId}/optimization/feedback`, feedbackAInput, 404);
    await call(feedbackPath, {...feedbackAInput, confirmedConditions: false}, 400);
    const [feedbackA, feedbackARetry] = await Promise.all([
      call(feedbackPath, feedbackAInput),
      call(feedbackPath, feedbackAInput),
    ]);
    assert.equal(feedbackA.dataset.id, feedbackARetry.dataset.id);
    assert.notEqual(feedbackA.dataset.id, datasetId);
    assert.equal(feedbackA.addedCount, 1);
    const partial = await repo.dataset(principal, project.id, feedbackA.dataset.id);
    assert.equal(partial.data.length, 5);
    const zeroRecord = partial.data.find(row => row.experimentId === 'BO-NEW-1');
    assert.equal(zeroRecord.yieldPercent, 0);
    const feedbackB = await call(feedbackPath, feedbackBInput);
    assert.notEqual(feedbackB.dataset.id, feedbackA.dataset.id);
    assert.equal(feedbackB.addedCount, 1);
    assert.equal((await call(feedbackPath, feedbackBInput)).dataset.id, feedbackB.dataset.id);
    // Retrying an earlier request cannot create a branch that loses later
    // measurements. Its original immutable version remains retrievable.
    assert.equal((await call(feedbackPath, feedbackAInput)).dataset.id, feedbackA.dataset.id);
    const noKeyRetry = {...feedbackBInput}; delete noKeyRetry.requestKey;
    const repeatedWithoutKey = await call(feedbackPath, noKeyRetry);
    assert.equal(repeatedWithoutKey.dataset.id, feedbackB.dataset.id);
    assert.equal(repeatedWithoutKey.addedCount, 0);
    const repeatedWithNewKey = await call(feedbackPath, {...feedbackAInput, requestKey: 'bo-feedback-A-repeat'});
    assert.equal(repeatedWithNewKey.dataset.id, feedbackB.dataset.id);
    assert.equal(repeatedWithNewKey.addedCount, 0);
    await call(feedbackPath, {...feedbackAInput, measurements: [{...feedbackAInput.measurements[0], yieldPercent: 10}]}, 409);
    await call(feedbackPath, {...feedbackAInput, requestKey: 'bo-feedback-A-conflict', measurements: [{...feedbackAInput.measurements[0], yieldPercent: 10}]}, 409);
    const updated = await repo.dataset(principal, project.id, feedbackB.dataset.id);
    assert.equal(updated.data.length, 6);
    assert.equal(updated.provenance.parentDatasetId, datasetId);
    assert.equal(updated.provenance.parentDatasetHash, original.sha256);
    assert.equal(updated.provenance.recommendationTaskId, done.id);
    assert.equal(updated.data.find(row => row.experimentId === 'BO-NEW-1').yieldPercent, 0);
    assert.equal(updated.data.find(row => row.experimentId === 'BO-NEW-2').yieldPercent, 25);
    assert.deepEqual(updated.data.find(row => row.experimentId === 'BO-NEW-1'), zeroRecord);
    assert.deepEqual((await repo.dataset(principal, project.id, partial.id)).data, partial.data);
    assert.deepEqual(updated.data.slice(0, 4), originalData);
    const unchanged = await repo.dataset(principal, project.id, datasetId);
    assert.deepEqual(unchanged.data, originalData);
    assert.equal(unchanged.sha256, original.sha256);
    assert.deepEqual((await repo.task(principal, project.id, done.id)).result.recommendations, done.result.recommendations);
    assert.equal((await repo.datasets(principal, project.id)).length, 3);

    const updatedCatalogue = await call(`${project.id}/experiments/${updated.id}/optimization`);
    const nextGroup = updatedCatalogue.groups.find(item => item.id === group.id);
    assert.equal(nextGroup.count, 6);
    const nextTask = await call(`${project.id}/tasks`, {kind: 'optimization', datasetId: updated.id, requestKey: 'bo-next-round', parameters: {groupId: nextGroup.id, mode: 'recommend', candidates: [...candidates, {id: 'candidate-d1', values: {solvent: 'Solvent-D', ligand: 'L1'}}]}});
    const nextDone = await complete(nextTask);
    assert.deepEqual(nextDone.result.recommendations.map(row => row.id), ['candidate-d1']);
    assert.equal(nextDone.result.excluded.filter(row => row.reason === 'already-observed-combination').length, 2);
    assert.equal(nextDone.result.settings.observationCount, 6);
    assert.equal(await repo.claim(), null);
    assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM mcp_tasks WHERE project_id=$1', [project.id])).rows[0].count, 4);
    assert.ok((await repo.artifacts(principal, project.id)).length >= 9);
  });
