import test from 'node:test';
import assert from 'node:assert/strict';
import {collectReactionCandidates,collectionScoringCandidates,collectionCsv} from '../src/services/reaction-candidate-collection.mjs';
import {recommendationRecordKind,partitionSchemeRecommendationRecords} from '../src/services/recommendation-record-context.mjs';
import {assembleRecommendations,suggestedRecommendationIds} from '../src/services/recommendation-assembly.mjs';
import {schemeWorkbookData,researchSchemeWorkbook} from '../src/services/research-scheme-workbook.mjs';
import {schemeReport} from '../src/services/research-scheme-report.mjs';
import {documentParserSettings} from '../src/services/document-parser-settings.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {recentReactionCandidateContext} from '../src/services/reaction-candidate-service.mjs';

const mol=(name,smiles='')=>({name,smiles,canonicalSmiles:smiles||null,status:smiles?'validated':'missing'});
const background=(acid='O=C(O)c1ccccc1')=>({title:'苯甲酸反应',reactants:[mol('苯磺酰叠氮（假定固定组分）','[N-]=[N+]=NS(=O)(=O)c1ccccc1'),mol('苯乙烯（假定固定组分）','C=Cc1ccccc1'),mol('苯甲酸',acid)],variableReactantIndices:[2],product:mol('产物结构待确定')});
const branch=()=>({title:'自由基-极性转换型酰氧磺酰化',reactants:[mol('未指定的磺酰叠氮'),mol('未指定的烯烃'),mol('未指定的羧酸')],product:mol('推定的 β-酰氧基烷基砜（具体结构未定）'),rationale:'机理设想，尚未验证'});
const job=(sequence,card,sessionId='same')=>({id:`J${sequence}`,sessionId,sequence,state:'completed',message:sequence===85?'基于前期筛选的磺酰叠氮、第三组分及烯烃底物研究机理':'推荐具体底物',result:{reactionCandidates:[{id:`R${sequence}`,basis:'hypothesis',uncertainties:['未经实验验证'],...card}]}});
async function inventory(jobs,bindings=[]){const c=collectReactionCandidates(jobs);c.scoringCandidates=await collectionScoringCandidates(c,bindings);return c;}

test('legacy mechanism records link to a unique earlier same-session reaction without inventing structures',async()=>{
 const b=branch(),before=structuredClone(b),c=await inventory([job(78,background()),job(85,b)]);
 assert.equal(c.researchBranches.length,1);assert.equal(c.scoringCandidates.length,1);
 assert.equal(c.scoringCandidates[0].name,'苯甲酸');assert.equal(c.scoringCandidates[0].selectable,true);
 const link=c.researchBranches[0].contextLink;
 assert.equal(link.status,'linked');assert.equal(link.method,'unique-prior-context');assert.equal(link.assumed,true);
 assert.equal(link.targetRecordId,c.records[0].id);assert.equal(c.scoringCandidates[0].relatedBranches.length,1);
 assert.deepEqual(b,before);assert.ok(c.researchBranches[0].reactants.every(m=>!m.canonicalSmiles));
 assert.deepEqual(suggestedRecommendationIds(c.scoringCandidates,'全部'),[c.scoringCandidates[0].id]);
 assert.match(collectionCsv(c),/机理分支/);assert.match(collectionCsv(c),/不作为独立底物评分/);
});

test('different compatible backgrounds require an explicit choice; manual binding is retained',async()=>{
 const jobs=[job(77,background('CC(=O)O')),job(78,background()),job(85,branch())];
 const c=await inventory(jobs),b=c.researchBranches[0];
 assert.equal(b.contextLink.status,'ambiguous');assert.equal(b.contextLink.options.length,2);
 assert.ok(c.scoringCandidates.every(c=>c.relatedBranches.length===0));
 const linked=await inventory(jobs,[{branch_record_id:b.id,target_record_id:c.records[1].id}]);
 assert.equal(linked.researchBranches[0].contextLink.method,'researcher');
 assert.equal(linked.scoringCandidates.filter(c=>c.relatedBranches.length).length,1);
 const stale=await inventory(jobs,[{branch_record_id:b.id,target_record_id:'foreign'}]);
 assert.equal(stale.researchBranches[0].contextLink.status,'ambiguous');
});

test('future, different-session and incompatible backgrounds are never automatically assumed',async()=>{
 for(const jobs of [[job(86,background()),job(85,branch())],[job(78,background(),'other'),job(85,branch())]]){
  const c=await inventory(jobs);assert.equal(c.researchBranches[0].contextLink.status,'ambiguous');
 }
 const different=background();different.reactants[2]=mol('甲醇','CO');
 const c=await inventory([job(78,different),job(85,branch())]);assert.equal(c.researchBranches[0].contextLink.status,'unresolved');
});

test('a concrete background survives many later standalone recommendations in chat context',()=>{
 const jobs=[job(1,background()),...Array.from({length:30},(_,i)=>job(i+2,{reactants:[mol('乙醇','CCO')],product:mol('待明确')}))];
 const context=recentReactionCandidateContext(jobs);
 assert.equal(context.candidates.length,24);assert.equal(context.concreteBackgrounds.length,1);
 assert.equal(context.concreteBackgrounds[0].reactants[2].name,'苯甲酸');
});

test('concrete substrate names and unknown products remain substrates even in a mechanism conversation',async()=>{
 for(const [name,smiles] of [['吲哚','c1ccc2[nH]ccc2c1'],['二苯基膦氧化物','O=P(c1ccccc1)c1ccccc1']]){
  const card={title:name,reactants:[mol(name,smiles)],product:mol('产物结构待明确'),rationale:'探讨竞争路径与机理'};
  const c=await inventory([job(85,card)]);assert.equal(c.researchBranches.length,0);assert.equal(c.scoringCandidates[0].selectable,true);
 }
 const c=await inventory([job(78,background()),job(85,{...background(),recordKind:'mechanism'})]);
 assert.equal(c.researchBranches.length,1);assert.equal(c.scoringCandidates.length,1);
 assert.equal(recommendationRecordKind({...branch(),title:'缺组分对照',rationale:''}),'control');
});

test('selected plan and exports retain linked hypotheses separately from substrate rows',async()=>{
 const c=await inventory([job(78,background()),job(85,branch())]);
 const r=assembleRecommendations(c,c.scoringCandidates.map(c=>c.id));
 assert.equal(r.screenings.length,1);assert.equal(r.researchBranches.length,1);
 assert.throws(()=>assembleRecommendations(c,[c.researchBranches[0].id]),/不属于/);
 const run={id:'fixture',version:1,status:'completed',stage:'complete',request:{},result:r};
 const data=await schemeWorkbookData(run);assert.equal(data.researchBranches.length,1);assert.equal(data.selectionCoverage.rows.length,1);
 assert.match(schemeReport(run),/关联的历史机理与对照设想/);assert.match(schemeReport(run),/自由基-极性转换/);
 const bytes=await researchSchemeWorkbook(run),inspect=promisify(execFile)(documentParserSettings().python,['-I','-B','-c',"import sys,io,json,openpyxl; w=openpyxl.load_workbook(io.BytesIO(sys.stdin.buffer.read())); print(json.dumps({'rows':w['机理与对照设想'].max_row,'title':w['机理与对照设想'].cell(2,3).value,'conditions':w['实验方案'].max_row}))"]);
 inspect.child.stdin.end(bytes);const actual=JSON.parse((await inspect).stdout);
 assert.equal(actual.rows,2);assert.equal(actual.conditions,2);assert.match(actual.title,/自由基/);
});

test('legacy branch conditions are archived instead of deleted or counted as substrate experiments',async()=>{
 const c=await inventory([job(78,background()),job(85,branch())]);
 const result=assembleRecommendations(c,c.scoringCandidates.map(c=>c.id));
 const b=c.researchBranches[0],legacy={id:'LEGACY',name:b.title,reactants:b.reactants,products:[b.product],origins:b.origins,rationale:b.rationale};
 result.allCandidates=[...result.candidates,legacy];
 result.screenings.push({candidateId:legacy.id,label:'B1',parameters:{temperature:{value:'25',unit:'°C',basis:'transfer-proposal'}},prerequisites:['待核对']});
 const original=structuredClone(result),derived=await partitionSchemeRecommendationRecords(result);
 assert.deepEqual(result,original);assert.equal(derived.screenings.length,1);assert.equal(derived.branchPlanArchive.screenings.length,1);
 const run={id:'fixture',version:1,status:'paused',request:{},result:derived};
 const data=await schemeWorkbookData(run);assert.equal(data.archivedBranchConditions.length,1);
 assert.match(schemeReport(run),/历史分支条件归档/);
});
