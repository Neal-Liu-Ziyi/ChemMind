import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {assembleRecommendations,isRecommendationPlanRequest,suggestedRecommendationIds} from '../src/services/recommendation-assembly.mjs';
import {schemeWorkbookData,researchSchemeWorkbook} from '../src/services/research-scheme-workbook.mjs';
import {documentParserSettings} from '../src/services/document-parser-settings.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';

const mol=(name,smiles)=>({name,smiles,canonicalSmiles:smiles,status:'validated'});
const fixed=mol('固定组分','C=C');
function collection(n=3){
 const records=Array.from({length:n},(_,i)=>({id:`R${i}`,reactants:[fixed,mol(`底物${i}`,'CO')],product:{name:`候选产物${i}`,canonicalSmiles:null},structureStatus:'incomplete',origins:[],uncertainties:['软件测试假说']}));
 return {scope:'project',snapshotHash:'snapshot',cutoff:'2026-10-23',contract:{language:'zh'},records,scoringCandidates:records.map((r,i)=>({id:`C${i}`,name:`底物${i}`,recordIds:[r.id],reactants:r.reactants,scoringTarget:{status:'resolved',contextKey:'G',fixedReactants:[fixed]}}))};
}
const run=result=>({version:1,status:'completed',request:{tableColumns:[]},result});
test('selection preserves exact subset, unresolved products and explicit missing conditions',async()=>{
 const c=collection();c.records.push({...c.records[0],id:'alternative',product:{name:'另一产物',canonicalSmiles:null}});c.scoringCandidates[0].recordIds.push('alternative');
 const r=assembleRecommendations(c,['C2','C0','C0']);
 assert.deepEqual(r.candidates.map(c=>c.id),['C2','C0']);assert.equal(r.screenings.length,2);assert.equal(r.products.length,3);assert.equal(r.assembly.coveredCount,2);
 assert.ok(r.screenings.every(s=>s.parameters.temperature.basis==='unknown'));assert.ok(r.gaps.some(g=>g.includes('温度')));assert.deepEqual(r.modelCalls,[]);
 const table=await schemeWorkbookData(run(r)),productCols=table.columns.map((c,i)=>c.id.startsWith('product')?i:-1).filter(i=>i>=0);
 assert.ok(productCols.some(i=>table.rows[1].values[i]==='另一产物'));assert.ok(!JSON.stringify(table.rows).includes('候选产物1'));
 assert.throws(()=>assembleRecommendations(c,[]),/至少/);assert.throws(()=>assembleRecommendations(c,['foreign']),/不属于/);
});
test('reuse only exact full reactant combinations, newest conditions, preserving stoichiometric order',()=>{
 const c=collection(1),candidate=c.scoringCandidates[0];
 const scheme=(id,reactants,temp)=>({id,version:1,result:{candidates:[{id:'OLD',reactants}],screenings:[{id:'S',label:'old',candidateId:'OLD',parameters:{temperature:{value:temp,unit:'°C',basis:'researcher'},substrate1Equivalents:{value:'2',unit:'eq',basis:'researcher'}}}]}});
 const wrong=scheme('wrong',[mol('other fixed','CC'),candidate.reactants[1]],'99');
 const newest=scheme('latest',[...candidate.reactants].reverse(),'0'),old=scheme('old',candidate.reactants,'50');
 const result=assembleRecommendations(c,['C0'],[wrong,newest,old]),row=result.screenings[0];
 assert.equal(row.parameters.temperature.value,'0');assert.equal(row.assemblySource.schemeId,'latest');assert.equal(row.reactants[0].name,'底物0');assert.equal(row.parameters.substrate1Equivalents.value,'2');
 assert.equal(assembleRecommendations(c,['C0'],[wrong]).screenings[0].parameters.temperature.basis,'unknown');
 candidate.reactants[0]={...fixed,canonicalSmiles:null};assert.equal(assembleRecommendations(c,['C0'],[old]).screenings[0].assemblySource,null);
});
test('all and named preselection are exact; exclusions require explicit choice',()=>{
 const candidates=['甲醇','苯甲醇','乙醇'].map((name,i)=>({id:`C${i}`,name,scoringTarget:{status:'resolved'}}));
 assert.deepEqual(suggestedRecommendationIds(candidates,'全部整理'),['C0','C1','C2']);
 assert.deepEqual(suggestedRecommendationIds(candidates,'只整理苯甲醇和乙醇'),['C1','C2']);
 assert.deepEqual(suggestedRecommendationIds(candidates,'排除甲醇，其余全部'),[]);
 assert.deepEqual(suggestedRecommendationIds(candidates,'整理实验方案'),[]);
});
test('the reported request opens project selection without model calls; downloads and new research stay separate',async()=>{
 const message='请根据推荐的反应底物 列出实验方案 包括 条件 底物 和产物 写成excel表格的形式';
 assert.equal(isRecommendationPlanRequest(message),true);
 for(const message of ['下载已有实验方案 Excel','重新推荐底物并生成实验方案','为什么推荐底物需要写实验方案','不要整理推荐底物的实验方案'])assert.equal(isRecommendationPlanRequest(message),false);
 const c=collection(),jobs=c.records.map((r,i)=>({id:`J${i}`,sequence:i,state:'completed',message:'推荐底物',result:{reactionCandidates:[{...r,variableReactantIndices:[1],evidence:[]}]}}));
 const result=await executeChatWorkflow({id:'A',projectId:'P',sequence:10,message,language:'zh',attachmentIds:[]},{recommendationJobs:async()=>jobs,generate:async()=>assert.fail('must not regenerate')});
 assert.equal(result.candidateCollection.scope,'project');assert.equal(result.candidateCollection.purpose,'scheme-selection');assert.equal(result.candidateCollection.total,3);assert.deepEqual(result.modelCalls,[]);
});
test('501 selected entries export across worksheets without truncation or executable formulas',{timeout:60000},async()=>{
 const c=collection(501);c.scoringCandidates[0].name='=HYPERLINK("test")';c.scoringCandidates[0].reactants[1].name='=HYPERLINK("test")';
 const result=assembleRecommendations(c,c.scoringCandidates.map(c=>c.id));assert.equal(result.assembly.coveredCount,501);
 const bytes=await researchSchemeWorkbook(run(result));
 const inspect=promisify(execFile)(documentParserSettings().python,['-I','-B','-c',`import sys,io,json,openpyxl
w=openpyxl.load_workbook(io.BytesIO(sys.stdin.buffer.read()))
print(json.dumps({'sheets':w.sheetnames,'rows':[w[s].max_row-1 for s in w.sheetnames if s.startswith('实验方案')],'coverage':w['所选推荐覆盖核对'].max_row-1,'formulas':sum(c.data_type=='f' for s in w for row in s for c in row),'last':w['实验方案2'].cell(2,1).value}))`],{maxBuffer:1024*1024});
 inspect.child.stdin.end(bytes);const parsed=JSON.parse((await inspect).stdout);
 assert.deepEqual(parsed.rows,[500,1]);assert.equal(parsed.coverage,501);assert.equal(parsed.formulas,0);assert.equal(parsed.last,'R501');
});
