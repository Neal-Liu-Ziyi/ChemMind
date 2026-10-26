import test from 'node:test';
import assert from 'node:assert/strict';
import {collectReactionCandidates,collectionSummary,collectionScoringCandidates,resolveScoringTargets,collectionCsv,isCompleteCollectionRequest,alignScoringRows} from '../src/services/reaction-candidate-collection.mjs';
import {prepareReactionCandidates} from '../src/services/reaction-candidate-service.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {executeRecommendation} from '../src/services/recommendation-service.mjs';
import {normalizeAssessment,candidateScopeHash,validateWeights,PRIORITY_DIMENSIONS} from '../src/services/recommendation-policy.mjs';
import {normalizeLab,deriveSchemeRequirements,normalizeRequirements,pricePortfolio} from '../src/services/procurement-policy.mjs';
import {prepareConversationSchemeInput} from '../src/services/scheme-conversation-context.mjs';
import {handleRecommendationChat} from '../src/services/recommendation-chat.mjs';
import {prepareSchemeDesign} from '../src/services/research-scheme-policy.mjs';

const mol=(name,smiles)=>({name,smiles,canonicalSmiles:smiles,status:'validated'});
const fixed=[mol('苯磺酰叠氮','[N-]=[N+]=NS(=O)(=O)c1ccccc1'),mol('苯乙烯','C=Cc1ccccc1')];
const card=(name,smiles,product='CO')=>({id:name,reactants:[...fixed,mol(name,smiles)],product:mol('候选产物',product),structureStatus:'validated',basis:'hypothesis',rationale:'待验证软件样例',evidence:[],uncertainties:['尚未实测']});
const jobs=[['甲醇','CO'],['二甲基二硫','CSSC'],['苯硫酚','Sc1ccccc1'],['乙醇','CCO'],['乙酸','CC(=O)O']].map(([name,s],i)=>({id:`J${i}`,sequence:i+1,state:'completed',message:'推荐第三组分',result:{reactionCandidates:[card(name,s)]}}));

const mixedAxes=()=>[
 {...card('乙酸','CC(=O)O'),id:'baseline'},
 {...card('苯甲酸','O=C(O)c1ccccc1'),id:'acid'},
 {id:'alkene',reactants:[fixed[0],mol('对甲氧基苯乙烯','C=Cc1ccc(OC)cc1'),mol('乙酸','CC(=O)O')],product:mol('候选产物','CO')},
];

test('a shared baseline belongs to both single-variable groups without disappearing or choosing an arbitrary role',async()=>{
 const input=mixedAxes(),before=structuredClone(input),targets=resolveScoringTargets(input);
 assert.deepEqual(input,before);assert.equal(targets.length,4);
 const groups=Map.groupBy(targets,c=>c.scoringTarget.contextKey);
 assert.equal(groups.size,2);
 assert.deepEqual([...groups.values()].map(g=>g.map(c=>c.name).sort()).sort(),[['乙酸','苯甲酸'].sort(),['苯乙烯','对甲氧基苯乙烯'].sort()].sort());
 assert.equal(targets.filter(c=>c.scoringTarget.sharedBaseline).length,2);
 assert.ok(targets.every(c=>c.scoringTarget.status==='resolved'));
 assert.deepEqual(resolveScoringTargets(targets),targets);
 const reversed=resolveScoringTargets(input.map(c=>({...c,reactants:c.reactants.toReversed()})));
 assert.deepEqual(reversed.map(c=>[c.id,c.name,c.scoringTarget.contextKey]).sort(),targets.map(c=>[c.id,c.name,c.scoringTarget.contextKey]).sort());
 const collection=collectReactionCandidates([{id:'J',state:'completed',sequence:1,result:{reactionCandidates:input}}]);
 collection.scoringCandidates=await collectionScoringCandidates(collection);
 assert.equal(collection.total,3);assert.equal(collection.scoringCandidates.length,4);
 assert.equal(collectionCsv(collection).split('\r\n').length,5);
 assert.ok(collection.scoringCandidates.every(c=>collection.records.some(r=>c.recordIds.includes(r.id))));
});

test('explicit third-component roles do not create an unwanted alkene comparison',()=>{
 const targets=resolveScoringTargets(mixedAxes().map(c=>({...c,variableReactantIndices:[2]})));
 assert.equal(targets.length,3);assert.deepEqual(targets.map(c=>c.name),['乙酸','苯甲酸','乙酸']);
 assert.equal(targets[0].scoringTarget.contextKey,targets[1].scoringTarget.contextKey);
 assert.notEqual(targets[0].scoringTarget.contextKey,targets[2].scoringTarget.contextKey);
});

test('shared baseline keeps every condition and quantity, but its procurement cost is not doubled',()=>{
 const candidates=resolveScoringTargets(mixedAxes()),value=(value,unit='')=>({value:String(value),unit,basis:'proposed'});
 const screenings=alignScoringRows([{id:'E1',candidateId:'baseline',parameters:{scale:value(1,'mmol'),substrate1Equivalents:value(1),substrate2Equivalents:value(1),substrate3Equivalents:value(1)}}],candidates);
 assert.equal(screenings.length,2);assert.deepEqual(screenings[0].parameters,screenings[1].parameters);
 const rows=deriveSchemeRequirements({candidates,screenings});assert.equal(rows.length,6);
 const baseline=candidates.filter(c=>c.sourceCandidateIds.includes('baseline'));
 const needs=normalizeRequirements(rows.map(r=>({...r,form:'neat',purity:'99%',scopeComplete:true})),candidates.map(c=>c.id));
 const quotes=needs.slice(0,3).map((r,i)=>({...r,id:'Q'+i,status:'confirmed',kind:'quote',amount:10,price:10,currency:'CNY',country:'CN',shipsTo:['CN'],shipping:0,tax:0,date:'2026-10-23',leadDays:0}));
 const settings=normalizeLab({country:'CN',currency:'CNY'}),opts={now:new Date('2026-10-23')};
 const single=pricePortfolio([baseline[0].id],needs,quotes,settings,opts),both=pricePortfolio(baseline.map(c=>c.id),needs,quotes,settings,opts);
 assert.equal(single.complete,true);assert.equal(single.consumptionTotal,3);
 assert.equal(both.purchaseTotal,single.purchaseTotal);assert.equal(both.consumptionTotal,single.consumptionTotal);assert.equal(both.requirementCount,3);
 const edited=needs.map((r,i)=>i===3?{...r,amount:2}:r);
 assert.ok(pricePortfolio(baseline.map(c=>c.id),edited,quotes,settings,opts).consumptionTotal>both.consumptionTotal);
 assert.throws(()=>alignScoringRows([{candidateId:'foreign'}],candidates),/不匹配/);
});

test('conversation schemes inherit the saved variable role when reactant order changes',async()=>{
 const previous={...mixedAxes()[0],variableReactantIndices:[2]},reactants=previous.reactants.toReversed();
 const input=await prepareConversationSchemeInput({goal:'固定其余组分，比较第三组分',components:['羧酸','烯烃','磺酰叠氮'],representatives:[{reactants,selectionReason:'沿用推荐',variableReactantIndices:[]}],constraints:[]},{job:{id:'new'},context:{recommendedReactions:{jobId:'old',candidates:[previous]}}});
 assert.deepEqual(input.candidates[0].variableReactantIndices,[0]);
 assert.equal(input.conversationReactions[0].basis,'previous-recommendation');
 assert.deepEqual(input.conversationReactions[0].variableReactantIndices,[0]);
 assert.equal(input.contract.comparisonTargets[0].name,'乙酸');
});

test('complete inventory retains all turns, merges exact reaction duplicates with provenance, preserves product alternatives',()=>{
 const duplicate={...jobs[0],id:'duplicate',sequence:7},alternative={...jobs[0],id:'alternative',sequence:8,result:{reactionCandidates:[card('甲醇','CO','CCO')]}};
 const c=collectReactionCandidates([...jobs,duplicate,alternative,{...jobs[0],state:'failed'}]);
 assert.equal(c.total,6);assert.equal(c.occurrenceCount,7);assert.equal(c.duplicateCount,1);assert.equal(c.records[0].origins.length,2);
 for(const j of jobs)assert.ok(collectionSummary(c).includes(j.result.reactionCandidates[0].reactants[2].name));
 assert.equal(collectionCsv(c).split('\r\n').length,7);
 const many=Array.from({length:230},(_,i)=>({...jobs[0],id:`old${i}`,sequence:i,result:{reactionCandidates:[{...card(`unknown${i}`,''),product:{name:'未定'}}]}}));
 assert.equal(collectReactionCandidates(many).total,230);
});

test('scoring follows variable substrates, classifications and stable fixed context, irrespective of reactant order',async()=>{
 const c=collectReactionCandidates(jobs),targets=await collectionScoringCandidates(c);
 assert.deepEqual(targets.map(x=>x.name),['甲醇','二甲基二硫','苯硫酚','乙醇','乙酸']);
 assert.equal(targets[1].categoryId,'disulfides');assert.equal(targets[0].categoryId,'alcohols');
 assert.equal(new Set(targets.map(x=>x.scoringTarget.contextKey)).size,1);
 assert.ok(targets.every(x=>x.scoringTarget.fixedReactants.length===2));
 const reordered=resolveScoringTargets(targets.map(x=>({...x,reactants:[...x.reactants].reverse()})));
 assert.deepEqual(reordered.map(x=>x.name),targets.map(x=>x.name));
 assert.notEqual(candidateScopeHash(targets),candidateScopeHash(targets.map(x=>({...x,scoringTarget:{...x.scoringTarget,contextKey:'different'}}))));
});

test('explicit index zero survives; ambiguity is excluded and cannot receive fabricated numeric scores',async()=>{
 const [saved]=await prepareReactionCandidates([{...card('甲醇','CO'),reactants:[mol('甲醇','CO'),...fixed],variableReactantIndices:[0]}]);
 assert.deepEqual(saved.variableReactantIndices,[0]);assert.equal(resolveScoringTargets([saved])[0].name,'甲醇');
 const ambiguous=resolveScoringTargets([{id:'A',...card('甲醇','CO'),variableReactantIndices:[0,2]}])[0];
 const a=normalizeAssessment(ambiguous,{dimensions:PRIORITY_DIMENSIONS.map(d=>({key:d.key,score:4,basis:'rule',reason:'Unsupported fabricated numerical value',assumptions:['fixture']}))});
 assert.equal(a.status,'excluded');assert.ok(a.dimensions.every(d=>d.score===null));
 const invalidBackground=resolveScoringTargets(jobs.map(j=>({...j.result.reactionCandidates[0],reactants:[{name:'bad',smiles:'invalid-fixed',status:'invalid'},...j.result.reactionCandidates[0].reactants.slice(1)]})));
 assert.equal(invalidBackground[0].name,'甲醇');assert.equal(invalidBackground[0].scoringTarget.backgroundVerified,false);
 const solo=resolveScoringTargets([{id:'solo',reactants:[mol('甲醇','CO')]}])[0];assert.equal(solo.name,'甲醇');assert.equal(solo.scoringTarget.backgroundVerified,false);
});

test('complete summary reads persisted records without model regeneration, and export protects formula cells',async()=>{
 const result=await executeChatWorkflow({id:'summary',projectId:'P',sequence:20,message:'把之前推荐的产物都汇总一下',attachmentIds:[]},{recommendationJobs:async()=>jobs,generate:async()=>assert.fail('No model required')});
 assert.equal(result.candidateCollection.total,5);assert.equal(result.modelCalls.length,0);assert.ok(result.answer.includes('二甲基二硫'));
 const c=collectReactionCandidates([{...jobs[0],result:{reactionCandidates:[{...card('=HYPERLINK("x")','CO'),variableReactantIndices:[2]}]}}]);c.scoringCandidates=await collectionScoringCandidates(c);assert.ok(collectionCsv(c).includes("'=HYPERLINK"));
 for(const s of ['不要总结之前推荐的产物','只要前 3 个推荐','给推荐底物打分'])assert.equal(isCompleteCollectionRequest(s),false);
});

test('worker receives the actual variable target, full background and products; unresolved-only batch uses no model',async()=>{
 const candidates=await collectionScoringCandidates(collectReactionCandidates(jobs.slice(0,2)));
 const task={id:'T',project_id:'P',input:{candidates,contract:{goal:'第三组分探索',sourceScope:'project',documentIds:[]},weights:validateWeights(),settings:normalizeLab({}),quotes:[],requirements:[]}},contexts=[];
 const repository={recommendationCheckpoint:async()=>{}};
 const result=await executeRecommendation(task,{repository,verifySources:async()=>{},retrieve:async()=>({sources:[],execution:{local:'empty'}}),generate:async({context})=>{contexts.push(context);return {output:{assessments:context.candidates.map(c=>({candidateId:c.id,dimensions:PRIORITY_DIMENSIONS.filter(d=>d.key!=='cost').map(d=>({key:d.key,score:2,basis:'rule',reason:'Software-only provisional chemical analogy',assumptions:['Unverified fixture'],sourceIds:[],missing:[]}))}))}};}});
 assert.equal(contexts[0].candidates[0].name,'甲醇');assert.equal(contexts[0].candidates[0].smiles,'CO');assert.equal(contexts[0].candidates[0].scoringTarget.fixedReactants.length,2);assert.equal(contexts[0].candidates[0].products.length,1);
 assert.equal(result.assessments[0].scoringTarget.contextKey,candidates[0].scoringTarget.contextKey);
 task.input.candidates=resolveScoringTargets([{...candidates[0],variableReactantIndices:[0,2]}]);
 const unresolved=await executeRecommendation(task,{repository,verifySources:async()=>{},generate:async()=>assert.fail('No model for unresolved-only batch')});assert.equal(unresolved.assessments[0].status,'excluded');
});

test('chat assessment chooses the complete conversation collection and preserves explicit scheme selection',async()=>{
 const requests=[],repo={recommendationHistory:async()=>[],procurementSettings:async()=>({settings:normalizeLab({})}),enqueueRecommendation:async(...args)=>{requests.push(args);return {id:'score'};}};
 const job={id:'Q',projectId:'P',message:'给之前推荐的底物评分'},request={action:'assess',intentQuote:job.message,origin:'latest'},options={repo,collection:{anchorId:'J5',total:5,occurrenceCount:5},scheme:{id:'S',status:'completed'}};
 const answer=await handleRecommendationChat(job,request,options);assert.equal(requests[0][1],'conversation');assert.equal(requests[0][2],'J5');assert.equal(answer.candidateCollection.total,5);
 await handleRecommendationChat(job,{...request,origin:'scheme'},options);assert.equal(requests[1][1],'scheme');
});

test('conversation experiment schemes validate the entire reactant set without a first-reactant anchor',async()=>{
 const reactants=[mol('乙酸','CC(=O)O'),mol('乙醇','CCO')],candidate={id:'combination',canonicalSmiles:null,reactants};
 const output={modelReactions:[{candidateRef:'C1',selectionReason:'fixture'}],products:[{candidateRef:'C1',title:'fixture',reactants,product:{name:'乙酸乙酯',smiles:'CCOC(C)=O'},evidence:[],reactionSites:[]}],controls:[],screenings:[]};
 const result=await prepareSchemeDesign(output,{candidates:[candidate],hypotheses:[],sources:[],contract:{}});
 assert.equal(result.products[0].usable,true);
 const mismatch=await prepareSchemeDesign({...output,products:[{...output.products[0],reactants:[reactants[0],mol('甲醇','CO')]}]},{candidates:[candidate],hypotheses:[],sources:[],contract:{}});
 assert.equal(mismatch.products[0].usable,false);
});

test('a contextual summarize request uses the complete ledger after intent routing, not the last three cards',async()=>{
 const message='汇总一下',job={id:'SUM',projectId:'P',sessionId:'S',sequence:20,message,attachmentIds:[],purpose:'auto',onlineAllowed:false,language:'zh'};let calls=0;
 const result=await executeChatWorkflow(job,{
  loadState:async()=>({project:{name:'fixture'},reactions:[],hypotheses:[],experimentResults:[]}),
  getChatState:async()=>({jobs:jobs.slice(-1),files:[],documents:[],legacyMessages:[],intake:{version:1,mode:'paused',fields:{}}}),
  recommendationJobs:async()=>jobs,fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},
  generate:async({outputSchema})=>{calls++;assert.equal(outputSchema.name,'research_chat_plan_v2');return {output:{intent:'answer',intentQuote:message,retrievalScope:'none',candidateCollectionRequest:{action:'summarize-all',intentQuote:message}}};}
 });
 assert.equal(calls,1);assert.equal(result.candidateCollection.total,5);assert.ok(result.answer.includes('甲醇'));
});

test('a contextual table request routes to selection instead of generating representative schemes',async()=>{
 const message='把这些列成表格吧',job={id:'TABLE',projectId:'P',sessionId:'S',sequence:20,message,attachmentIds:[],purpose:'auto',onlineAllowed:false,language:'zh'};let calls=0;
 const result=await executeChatWorkflow(job,{
  loadState:async()=>({project:{name:'fixture'},reactions:[],hypotheses:[],experimentResults:[]}),
  getChatState:async()=>({jobs:jobs.slice(-1),files:[],documents:[],legacyMessages:[],intake:{version:1,mode:'paused',fields:{}}}),
  recommendationJobs:async()=>jobs,fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},
  handleSchemeRequest:async()=>assert.fail('no representative scheme'),
  generate:async({context,outputSchema})=>{calls++;assert.equal(outputSchema.name,'research_chat_plan_v2');assert.match(context.researchSchemeInstructions,/select-for-scheme/);return {output:{intent:'answer',intentQuote:message,retrievalScope:'none',candidateCollectionRequest:{action:'select-for-scheme',intentQuote:message}}};}
 });
 assert.equal(calls,1);assert.equal(result.candidateCollection.total,5);assert.equal(result.candidateCollection.scope,'project');assert.equal(result.candidateCollection.purpose,'scheme-selection');
});
