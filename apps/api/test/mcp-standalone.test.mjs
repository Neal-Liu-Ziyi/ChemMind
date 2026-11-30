import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, readFile, readdir, rm, mkdir, cp, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {analyzeRows, analysisFiles} from '../../../services/mcp-analysis/lib/analysis.mjs';
import {parseCsv, writeArtifacts} from '../../../services/mcp-analysis/lib/io.mjs';
import {executeTool} from '../../../services/mcp-analysis/lib/tools.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const service = path.join(root, 'services/mcp-analysis');
before(() => execFileSync(process.execPath, [path.join(service, 'scripts/build.mjs')]));

test('CLI and server imports from stdin do not resolve a nonexistent dash entrypoint or auto-start', () => {
  const script = `import {main} from './cli.mjs'; import {analysisServer} from './server.mjs'; if (typeof main !== 'function' || typeof analysisServer !== 'function') throw new Error('Missing exports'); console.log('imports-only');`;
  const output = execFileSync(process.execPath, ['--input-type=module', '-'], {input: script, cwd: service, encoding: 'utf8', timeout: 5000});
  assert.equal(output, 'imports-only\n');
});

test('CLI describe returns one requested tool schema and rejects missing or unknown names', () => {
  const command = [path.join(service, 'cli.mjs'), 'describe'];
  const output = JSON.parse(execFileSync(process.execPath, [...command, '--tool', 'chemistry_encode_molecule'], {encoding: 'utf8'}));
  assert.equal(output.name, 'chemistry_encode_molecule');
  assert.deepEqual(output.inputSchema.required, ['smiles']);
  assert.equal(output.inputSchema.properties.includeDepiction.type, 'boolean');
  assert.equal(Array.isArray(output), false);
  for (const [flags, message] of [[[], /requires exactly --tool/], [['--tool'], /requires exactly --tool/], [['--tool', 'missing_tool'], /Unknown tool: missing_tool/]]) {
    assert.throws(() => execFileSync(process.execPath, [...command, ...flags], {stdio: 'pipe'}), error => {
      assert.equal(error.status, 1);
      assert.equal(error.stdout.toString(), '');
      assert.match(error.stderr.toString(), message);
      return true;
    });
  }
});

test('standalone analysis preserves zero, duplicates, fractions and sample deviation with English output', () => {
  const args = {groupColumn: 'class', valueColumn: 'yield', unit: 'fraction', language: 'en'};
  const rows = [{class: 'a', yield: '0'}, {class: 'a', yield: '100%'}, {class: 'a', yield: '0'}, {class: 'b', yield: '.5'}, {class: 'b', yield: ''}];
  const result = analyzeRows(rows, args);
  assert.deepEqual(result.duplicateRows, [3]);
  assert.equal(result.includedRows, 4);
  assert.equal(result.groups[0].mean, 100 / 3);
  assert.equal(result.groups[0].sd, Math.sqrt(10000 / 3));
  assert.equal(result.groups[1].mean, 50);
  assert.equal(result.groups[1].sd, null);
  assert.doesNotMatch(JSON.stringify(result), /\p{Script=Han}/u);
  assert.match(analyzeRows(rows, {...args, language: 'zh'}).limitations[0], /描述/);
  assert.throws(() => analyzeRows(rows, {...args, language: 'fr'}), /language/);
});

test('CSV parsing preserves quoted commas, newlines, escaped quotes and catches malformed records', () => {
  assert.deepEqual(parseCsv('\ufeffclass,yield,note\r\n"acid, aryl",0,"line\n""quoted"""\r\n'), [{class: 'acid, aryl', yield: '0', note: 'line\n"quoted"'}]);
  assert.throws(() => parseCsv('a,a\n1,2'), /unique/);
  assert.throws(() => parseCsv('a,b\n1'), /expected/);
  assert.throws(() => parseCsv('a,b\n"1,2'), /unterminated/);
  assert.throws(() => parseCsv('a,b\n"1"x,2'), /Malformed/);
});

test('numeric CSV cells round trip negative results and SVG labels follow the requested language', () => {
  const result = analyzeRows([{group: 'control', value: -20}, {group: 'control', value: 0}], {groupColumn: 'group', valueColumn: 'value', unit: 'numeric', language: 'en'});
  const english = analysisFiles(result, {language: 'en'});
  const [row] = parseCsv(english.find(file => file.mediaType === 'text/csv').text);
  assert.equal(Number(row.mean), -10);
  assert.equal(Number(row.min), -20);
  assert.equal(Number(row.max), 0);
  assert.equal(Number(row.sd), result.groups[0].sd);
  assert.match(english.find(file => file.mediaType === 'image/svg+xml').text, /Group means \(value\)/);
  assert.doesNotMatch(english.find(file => file.mediaType === 'image/svg+xml').text, /\p{Script=Han}/u);
  assert.match(analysisFiles(result, {language: 'zh'}).find(file => file.mediaType === 'image/svg+xml').text, /各组均值 \(数值\)/);
});

test('a source checkout runs platform statistics and default MCP without generated vendor/dist files', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'chemmind-source-'));
  try {
    const cleanService = path.join(directory, 'services/mcp-analysis');
    const cleanApi = path.join(directory, 'apps/api/src/services');
    await mkdir(cleanApi, {recursive: true});
    await mkdir(cleanService, {recursive: true});
    await cp(path.join(service, 'lib'), path.join(cleanService, 'lib'), {recursive: true});
    await cp(path.join(service, 'server.mjs'), path.join(cleanService, 'server.mjs'));
    await cp(path.join(root, 'apps/api/src/services/mcp-analysis.mjs'), path.join(cleanApi, 'mcp-analysis.mjs'));
    await symlink(path.join(root, 'node_modules'), path.join(directory, 'node_modules'), 'dir');
    const script = `const {analyzeRows}=await import('./apps/api/src/services/mcp-analysis.mjs'); const {analysisServer}=await import('./services/mcp-analysis/server.mjs'); console.log(JSON.stringify(analyzeRows([{g:'a',y:0}],{groupColumn:'g',valueColumn:'y',language:'en'}))); await analysisServer().close();`;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {cwd: directory, encoding: 'utf8'});
    assert.equal(JSON.parse(output).groups[0].mean, 0);
  } finally { await rm(directory, {recursive: true, force: true}); }
});

test('artifacts escape SVG and spreadsheet formulas, and existing outputs are never overwritten', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'chemmind-artifacts-'));
  try {
    const result = analyzeRows([{group: '=1+1<script>', value: 0}], {groupColumn: 'group', valueColumn: 'value', unit: 'numeric', language: 'en'});
    const files = analysisFiles(result);
    assert.match(files[1].text, /'=1\+1/);
    assert.match(files[2].text, /&lt;script&gt;/);
    await writeFile(path.join(directory, 'group-summary.csv'), 'keep');
    await assert.rejects(writeArtifacts(directory, files), /never overwritten/);
    assert.equal(await readFile(path.join(directory, 'group-summary.csv'), 'utf8'), 'keep');
    assert.deepEqual(await readdir(directory), ['group-summary.csv']);
  } finally { await rm(directory, {recursive: true, force: true}); }
});

test('CLI produces matching JSON/CSV/SVG files from CSV and accepts JSON tool arguments', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'chemmind-cli-'));
  try {
    const input = path.join(directory, 'input.csv'), out = path.join(directory, 'results');
    await writeFile(input, 'class,yield\nalcohol,40\nalcohol,80\n');
    const command = [path.join(service, 'cli.mjs'), 'analyze', '--input', input, '--group', 'class', '--value', 'yield', '--unit', 'percent', '--out-dir', out];
    const result = JSON.parse(execFileSync(process.execPath, command, {encoding: 'utf8'}));
    assert.equal(result.groups[0].mean, 60);
    assert.deepEqual(JSON.parse(await readFile(path.join(out, 'analysis.json'), 'utf8')), result);
    assert.deepEqual((await readdir(out)).sort(), ['analysis.json', 'group-means.svg', 'group-summary.csv']);
    assert.throws(() => execFileSync(process.execPath, command, {stdio: 'pipe'}));
    const args = path.join(directory, 'molecule.json');
    await writeFile(args, JSON.stringify({smiles: 'CCO', includeDepiction: true}));
    const chemistry = JSON.parse(execFileSync(process.execPath, [path.join(service, 'cli.mjs'), 'call', '--tool', 'chemistry_encode_molecule', '--input', args, '--out-dir', path.join(directory, 'molecule')], {encoding: 'utf8'}));
    assert.equal(chemistry.status, 'validated');
    assert.equal(chemistry.canonicalSmiles, 'CCO');
    assert.match(await readFile(path.join(directory, 'molecule/molecule.svg'), 'utf8'), /<svg/);
  } finally { await rm(directory, {recursive: true, force: true}); }
});

test('real MCP stdio discovery preserves default tools and returns optional embedded artifacts', async () => {
  const client = new Client({name: 'standalone-test', version: '1.0.0'});
  const transport = new StdioClientTransport({command: process.execPath, args: [path.join(service, 'server.mjs')], stderr: 'pipe'});
  try {
    await client.connect(transport);
    const {tools} = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name), ['analyze_yields', 'check_data']);
    const output = await client.callTool({name: 'analyze_yields', arguments: {rows: [{class: 'a', yield: 0}, {class: 'a', yield: 100}], groupColumn: 'class', valueColumn: 'yield', unit: 'percent', language: 'en', includeArtifacts: true}});
    assert.equal(output.structuredContent.groups[0].mean, 50);
    assert.equal(output.content.filter(item => item.type === 'resource').length, 3);
    const invalid = await client.callTool({name: 'check_data', arguments: {rows: [{nested: {a: 1}}], language: 'en'}});
    assert.equal(invalid.isError, true);
    assert.doesNotMatch(invalid.content[0].text, /\p{Script=Han}/u);
  } finally { await client.close(); }
});

test('optional chemistry reuses RDKit for identity, SMARTS, reaction pattern and element-source bounds', async () => {
  const options = {chemistry: true};
  const call = async (name, args) => (await executeTool(name, {...args, language: 'en'}, options)).result;
  assert.equal((await call('chemistry_compare_identity', {referenceSmiles: 'CCO', predictedSmiles: 'OCC'})).exact, true);
  assert.equal((await call('chemistry_similarity', {leftSmiles: 'CCO', rightSmiles: 'OCC'})).similarity, 1);
  assert.equal((await call('chemistry_match_smarts', {smiles: 'CCO', smarts: '[OX2H]'})).matched, true);
  assert.equal((await call('chemistry_encode_molecule', {smiles: 'definitely-invalid'})).status, 'invalid');
  assert.equal((await call('chemistry_match_reaction_pattern', {reactionSmiles: 'CCO>>CC=O', reactionSmarts: '[OX2H]>>[CX3]=[OX1]'})).matched, true);
  const audit = await call('chemistry_audit_reaction_elements', {reactants: ['CCO'], product: 'CCCl'});
  assert.equal(audit.status, 'missing-element-source');
  assert.equal(audit.missingProductElements[0].symbol, 'Cl');
  assert.equal(audit.conservation, 'not-assessed');
});

test('all optional groups discover through a real SDK client and return chemistry and priority artifacts', async () => {
  const client = new Client({name: 'standalone-full-test', version: '1.0.0'});
  const transport = new StdioClientTransport({command: process.execPath, args: [path.join(service, 'server.mjs'), '--chemistry', '--modeling', '--priority'], stderr: 'pipe'});
  try {
    await client.connect(transport);
    const {tools} = await client.listTools();
    assert.equal(tools.length, 14);
    assert.ok(tools.some(tool => tool.name === 'modeling_train'));
    const molecule = await client.callTool({name: 'chemistry_encode_molecule', arguments: {smiles: 'CCO', includeDepiction: true, language: 'en'}});
    assert.equal(molecule.structuredContent.status, 'validated');
    assert.ok(molecule.content.some(item => item.type === 'resource' && item.resource.mimeType === 'image/svg+xml'));
    const rubric = await client.callTool({name: 'priority_rubric', arguments: {language: 'en', includeArtifacts: true}});
    assert.equal(rubric.structuredContent.version, 'research-priority-v5-continuous');
    assert.equal(rubric.structuredContent.dimensions.length, 6);
    assert.doesNotMatch(JSON.stringify(rubric.structuredContent), /\p{Script=Han}/u);
  } finally { await client.close(); }
});

test('modeling requires reviewed hashed source snapshots and retains original baseline evaluation', async () => {
  const {encodeMolecule} = await import('../../../packages/chemistry/src/rdkit-encoder.mjs');
  const source = {reactions: [], evidence: [], components: [], reactionEncodings: [], componentEncodings: []};
  for (let index = 0; index < 15; index++) {
    const smiles = 'C'.repeat(index + 1) + 'O', encoded = await encodeMolecule(smiles);
    const createdAt = `2025-01-${String(index + 1).padStart(2, '0')}T00:00:00Z`;
    source.evidence.push({id: `E${index}`, availableToSystemAt: createdAt, evidenceBasis: 'observed', sourceAvailable: true, sourceFingerprint: `synthetic-fixture-${index}`});
    source.reactions.push({id: `R${index}`, sourceEvidenceId: `E${index}`, availableToSystemAt: createdAt, observedAt: createdAt, revisionNumber: 1, title: `Synthetic ${index}`, yieldPercent: 20 + 3 * index, temperatureC: 20 + index, durationHours: 1});
    source.components.push({id: `C${index}`, reactionId: `R${index}`, role: 'reactant', position: 0, smiles});
    source.reactionEncodings.push({id: `RE${index}`, reactionId: `R${index}`, createdAt, status: 'validated', canonicalReactionSmiles: `${smiles}>>${smiles}`, toolkit: 'RDKit', toolkitVersion: 'fixture', encodingProfile: 'auto-r-rdkit-v1'});
    source.componentEncodings.push({id: `CE${index}`, componentId: `C${index}`, createdAt, ...encoded});
  }
  const configuration = {target: 'yield-percent', informationCutoff: '2025-02-01T00:00:00Z', testFraction: 0.2};
  const options = {modeling: true};
  const preview = await executeTool('modeling_preview', {source, configuration, language: 'en'}, options);
  assert.equal(preview.result.snapshot, null);
  assert.equal(preview.result.preview.metrics.trainCount, 12);
  await assert.rejects(executeTool('modeling_preview', {source, configuration, freeze: true, language: 'en'}, options), /reviewConfirmed/);
  const {result: {snapshot}} = await executeTool('modeling_preview', {source, configuration, freeze: true, reviewConfirmed: true, expectedPreviewHash: preview.result.preview.previewHash, language: 'en'}, options);
  const check = await executeTool('modeling_check', {snapshot, language: 'en'}, options);
  assert.equal(check.result.readiness.ready, true);
  const model = await executeTool('modeling_train', {snapshot, configuration: {algorithm: 'ridge-regression', regularization: 1, randomSeed: 42}, language: 'en'}, options);
  assert.equal(model.result.algorithmVersion, 'auto-r-ridge-v1');
  assert.equal(model.result.evaluationProtocol, 'frozen-temporal-holdout-v1');
  assert.equal(model.result.predictions.length, 15);
  assert.equal(model.files.length, 3);
  const predictionRows = parseCsv(model.files.find(file => file.name === 'model-predictions.csv').text);
  assert.ok(model.result.predictions.some(row => row.residual < 0));
  for (const [index, row] of model.result.predictions.entries()) {
    assert.equal(Number(predictionRows[index].observed), row.observed);
    assert.equal(Number(predictionRows[index].predicted), row.predicted);
    assert.equal(Number(predictionRows[index].residual), row.residual);
  }
  const changed = structuredClone(snapshot);
  changed.source.reactions[0].yieldPercent = 99;
  await assert.rejects(executeTool('modeling_check', {snapshot: changed, language: 'en'}, options), /hash mismatch/);
  await assert.rejects(executeTool('modeling_train', {snapshot: {immutable: true, rows: []}, configuration: {algorithm: 'ridge-regression', regularization: 1, randomSeed: 42}, language: 'en'}, options), /Invalid tool arguments/);
});
