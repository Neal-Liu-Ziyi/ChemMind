import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {syntheticExperiments} from '../../../tests/helpers/synthetic-experiments.mjs';
import {parseMcpDataset} from '../src/services/mcp-dataset.mjs';
import {analyzeExperiments,heatmapSvg,experimentsCsv,scopeSvg} from '../src/services/experimental-results.mjs';
const python=process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE;
const row=(id,value,extra={})=>({schemaVersion:'chemistry-final-v1',recordId:id,sourceHash:'fixture',sourceFile:'fixture.xlsx',sourceSheet:'Sheet1',sourceRow:2,identity:id,experimentId:id,family:'azide',plate:'PL14',section:'azide:52',yieldStatus:'recorded',yieldPercent:value,yieldRaw:String(value),yieldMethod:'NMR',duplicateStatus:'',substrate1Raw:'CC',substrate1Smiles:'CC',substrate2Raw:'CO',substrate2Smiles:'CO',substrate3Raw:'',substrate3Smiles:'',solvent:'DCE',catalyst:'Cat',ligand:'L1',...extra});
test('experimental grouping preserves zero, excludes uncertain and duplicate identities, and separates substrates',()=>{
 const r=analyzeExperiments([row('zero',0),row('high',70,{solvent:'EA'}),row('pending',null,{yieldStatus:'needs-review',yieldRaw:'101不确定'}),row('duplicate',50,{duplicateStatus:'identity-needs-review'}),row('different',60,{substrate2Raw:'CN',substrate2Smiles:'CN'})]);
 assert.equal(r.totalRows,5);assert.equal(r.includedRows,3);assert.equal(r.reviewRows,1);assert.equal(r.duplicateRows,1);assert.equal(r.comparisons.length,1);assert.equal(r.comparisons[0].min,0);assert.equal(r.comparisons[0].max,70);assert.equal(r.comparisons[0].count,2);
 assert.equal(r.includedRows+r.excluded.length,r.totalRows);
});
test('heatmap does not silently average observations or interpolate absent cells; exports escape text',()=>{
 const r=analyzeExperiments([row('a',20,{catalyst:'<script>'}),row('b',80,{catalyst:'<script>'}),row('c',40,{solvent:'EA',ligand:'L2'})]);
 const svg=heatmapSvg(r.comparisons[0]);assert.match(svg,/2 records/);assert.match(svg,/No observation/);assert.doesNotMatch(svg,/>50%<|<script>/);assert.match(svg,/&lt;script&gt;/);
 assert.match(experimentsCsv([row('=CMD()',0)]),/'=CMD\(\)/);
});
test('scope export retains all recorded substrates and never invents a missing product',async()=>{
 const svg=await scopeSvg([row('a',50,{substrate3Raw:'CN',substrate3Smiles:'CN'})]);
 for(const i of [1,2,3])assert.match(svg,new RegExp(`Substrate ${i}`));assert.doesNotMatch(svg,/Source product/);assert.match(svg,/50%/);
});
test('segmented parser handles repeated headers, fractional units, raw provenance and uncertainty',async()=>{
 const script=`import json,io,base64,sys\nfrom openpyxl import Workbook\np=json.load(open(sys.argv[1]))\nb=Workbook();s=b.active;s.title='Sheet1'\nfor section,vals in [('azide:52',[0,.61,'101不确定']),('azide:122',[.44])]:\n x=next(p for p in p if p['section']==section);s.append(x['header'])\n for i,v in enumerate(vals):\n  n=s.max_row+1;s.cell(n,1,'CFC1-PL14-W'+str(i+1));s[x['yieldColumn']+str(n)]=v\n  for c,sm in zip(x['substrateColumns'],['CC','CO','CN']):s[c+str(n)]=sm\nraw=io.BytesIO();b.save(raw);print(base64.b64encode(raw.getvalue()).decode())`;
 const base64=execFileSync(python,['-I','-c',script,new URL('../../../services/document-parser/profiles/chemistry-final-v1.json',import.meta.url).pathname],{encoding:'utf8'}).trim();
 const parsed=await parseMcpDataset({filename:'test.xlsx',base64},{experimental:true});
 assert.equal(parsed.rows.length,4);assert.deepEqual(parsed.rows.map(r=>r.yieldPercent),[0,61,null,44]);assert.equal(parsed.rows[2].yieldRaw,'101不确定');assert.equal(parsed.rows[2].yieldStatus,'needs-review');assert.ok(parsed.rows[0].rawCells.includes('CFC1-PL14-W1'));assert.equal(parsed.rows[0].duplicateStatus,'identity-needs-review');
});
test('synthetic plates reconcile independently and preserve the complete screen',async()=>{
 const parsed=await parseMcpDataset(syntheticExperiments(),{experimental:true});
 const report=analyzeExperiments(parsed.rows);
 assert.equal(report.totalRows,29);assert.equal(report.includedRows,28);assert.equal(report.reviewRows,1);
 const g=report.comparisons.find(g=>g.plate==='PL91');
 assert.equal(g.count,24);assert.equal(new Set(g.records.map(r=>JSON.stringify([r.solvent,r.catalyst,r.ligand]))).size,24);
 assert.equal(g.min,0);assert.equal(g.max,23);
 assert.equal(report.comparisons.find(group=>group.plate==='PL92').count,4);
});
