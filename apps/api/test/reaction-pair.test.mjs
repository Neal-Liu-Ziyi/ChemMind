import test from 'node:test';
import assert from 'node:assert/strict';
import {entityMentions,CHEMICAL_ENTITIES,normalizeEntityPlan,localEntityPlan} from '../src/services/chemical-entity-policy.mjs';
import {selectReactionEvidence,validateReactionPairs,explicitReactionMatch} from '../src/services/reaction-pair-policy.mjs';
import {buildKnowledgeCard} from '../src/services/paper-query-policy.mjs';
import {runPaperCatalogQuery} from '../src/services/paper-catalog-query.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
import {citationEvidence} from '../src/services/chat-citation-service.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const plan=localEntityPlan('哪些论文直接研究苯甲酸与乙醇');
const card=(text,id='D',extra={})=>({documentId:id,title:`Study ${id}`,setId:`SET${id}`,extractionId:`EXT${id}`,excerpts:[{chunkId:`C${id}`,ordinal:1,kind:'paragraph',section:['Results'],text,pages:[2],members:[],contextMembers:[],...extra}]});
const pair=(source,overrides={})=>({sourceId:source.id,status:'confirmed',origin:'this-study',relationStatus:'same-experiment',participants:[{entityId:'benzoic-acid',unitId:source.evidenceUnits[0].unitId,mention:'benzoic acid',role:'acid'},{entityId:'ethanol',unitId:source.evidenceUnits.at(-1).unitId,mention:'ethanol',role:'alcohol'}],evidence:source.evidenceUnits.map(u=>({unitId:u.unitId,quote:u.text.trim()})),explanation:'This study tested both reactants in one experiment.',...overrides});
test('one concatenated legacy term resolves into two independent chemical identities',()=>{
 const entities=normalizeEntityPlan({terms:['benzoic acid ethanol']}).entities;
 assert.deepEqual(entities.map(e=>e.id),['benzoic-acid','ethanol']);
 const selection=selectReactionEvidence([card('In this study, the esterification of benzoic acid with ethanol was investigated.')],['benzoic acid ethanol']);
 assert.equal(selection.sources.length,1);assert.equal(explicitReactionMatch(selection.sources[0],plan).status,'confirmed');
});
test('identity aliases match but methanol, salts, substituted acids and product names do not impersonate reactants',()=>{
 const ethanol=CHEMICAL_ENTITIES.find(e=>e.id==='ethanol'),acid=CHEMICAL_ENTITIES.find(e=>e.id==='benzoic-acid');
 assert.equal(entityMentions('EtOH and ethyl alcohol',ethanol).length,2);
 for(const text of ['methanol','phenylethanol','ethanolamine'])assert.equal(entityMentions(text,ethanol).length,0);
 for(const text of ['4-nitrobenzoic acid','hydroxy benzoic acid','苯甲酸乙酯','苯甲酸钠'])assert.equal(entityMentions(text,acid).length,0,text);
 assert.equal(entityMentions('benzoic\n acid',acid).length,1);
 assert.equal(entityMentions('ben-\nzoic acid',acid).length,1);assert.equal(entityMentions('etha-\nnol',ethanol).length,1);
});
test('aliases and intervening words recall candidates across sentences without automatic confirmation',()=>{
 const selected=selectReactionEvidence([card('We selected benzoic acid. EtOH was then added to the same reaction.')],plan);
 assert.equal(selected.sources.length,1);assert.equal(explicitReactionMatch(selected.sources[0],plan),null);
 const s=selected.sources[0],m=pair(s);m.participants[1].mention='EtOH';
 assert.equal(validateReactionPairs({matches:[m]},[s],plan)[0].status,'confirmed');
});
test('cross-page entity evidence remains separate and preserves provenance in citations',async()=>{
 const c=card('We used benzoic acid in this experiment.');c.excerpts.push({chunkId:'C-next',ordinal:2,kind:'paragraph',section:['Results'],text:'In the same experiment, ethanol was added as the alcohol reactant.',pages:[3],members:[],contextMembers:[]});
 const selected=selectReactionEvidence([c],plan);assert.equal(selected.sources[0].evidenceUnits.length,2);
 const job={id:'cross-page',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇',language:'en'};
 const result=await runPaperCatalogQuery(job,{getKnowledgeCards:async()=>({cards:[c],pending:[]}),generate:async()=>({output:{matches:[pair(selected.sources[0])]},usage:{input_tokens:10,output_tokens:10}})},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(result.citations.length,2);assert.deepEqual(result.citations.map(s=>s.pageNumber),[2,3]);
 for(const s of result.citations)assert.equal(citationEvidence(result,s.id).quotes.length,1);
});
test('different experiments, prior work, negation and solvent use cannot become direct reaction evidence',()=>{
 for(const text of ['We used benzoic acid. Another reaction used ethanol.','Smith et al. studied benzoic acid with ethanol.','The reaction of benzoic acid with ethanol was not studied.','We used benzoic acid; ethanol was used only as a solvent.']){
  const s=selectReactionEvidence([card(text)],plan).sources[0];
  assert.equal(validateReactionPairs({matches:[pair(s)]},[s],plan)[0].status,'needs-review',text);
 }
});
test('unlinked distant chunks cannot be turned into one experiment',()=>{
 const c=card('We used benzoic acid.');c.excerpts.push({...c.excerpts[0],chunkId:'far',ordinal:40,pages:[12],text:'We used ethanol.'});
 const s=selectReactionEvidence([c],plan).sources[0];assert.equal(validateReactionPairs({matches:[pair(s)]},[s],plan)[0].status,'needs-review');
});
test('different table rows are not paired; a single row can support a substrate entry',()=>{
 const text='row 1 acid: benzoic acid\nrow 2 alcohol: ethanol';
 const members=[{cellId:'a',blockId:'T',row:0,column:0,exactText:'benzoic acid',locators:[]},{cellId:'b',blockId:'T',row:1,column:1,exactText:'ethanol',locators:[]}];
 const c=card(text,'D',{kind:'table',members});const s=selectReactionEvidence([c],plan).sources[0];
 assert.equal(validateReactionPairs({matches:[pair(s,{relationStatus:'same-substrate-entry'})]},[s],plan)[0].status,'needs-review');
 s.evidenceUnits[0].members[1].row=0;
 assert.equal(validateReactionPairs({matches:[pair(s,{relationStatus:'same-substrate-entry'})]},[s],plan)[0].status,'confirmed');
});
test('cards persist source-backed acid/alcohol relationships, not just a summary',()=>{
 const text='In this study, esterification of benzoic acid with ethanol was investigated.';
 const c=buildKnowledgeCard({id:'D',title:'Experiment'},'E','SET',[{id:'C',ordinal:1,kind:'paragraph',eligible:true,retrieval_text:text,source_objects:{locators:[{pageNumber:2}]}}]);
 assert.equal(c.version,'source-card-v3');assert.equal(c.relationships.length,1);assert.equal(c.relationships[0].acid.id,'benzoic-acid');assert.equal(c.relationships[0].alcohol.id,'ethanol');assert.equal(c.relationships[0].evidence[0].quote,text);
});
test('empty retrieval is an incomplete diagnostic result and does not pay for query translation for known entities',async()=>{
 const job={id:'empty',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇'};
 const r=await runPaperCatalogQuery(job,{getKnowledgeCards:async()=>({cards:[card('Oleic acid was studied.')],pending:[]}),generate:async()=>assert.fail('No model call expected')},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(r.partial,true);assert.equal(r.stopReason,'entity-retrieval-incomplete');assert.equal(r.budgetUsage.tokens,0);assert.match(r.answer,/未召回候选/);
});
test('a timed out relation pass retains explicit matches and does not retry unknown requests',async()=>{
 const direct=card('In this study, esterification of benzoic acid with ethanol was investigated.','direct');
 const uncertain=card('We considered benzoic acid. Ethanol was available.','pending');
 const job={id:'timeout',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇'};let calls=0;
 const result=await runPaperCatalogQuery(job,{relationTimeoutMs:10,getKnowledgeCards:async()=>({cards:[direct,uncertain],pending:[]}),generate:async input=>{calls++;await delay(1000,undefined,{signal:input.signal});assert.fail('must time out');}},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(calls,1);assert.equal(result.citations.length,1);assert.match(result.answer,/Study direct/);assert.match(result.answer,/尚待核查/);assert.ok(result.budgetUsage.uncertainTokens>0);
});
test('a native TimeoutError retains explicit matches instead of failing the whole lookup',async()=>{
 const direct=card('In this study, esterification of benzoic acid with ethanol was investigated.','direct-timeout');
 const uncertain=card('We considered benzoic acid. Ethanol was available.','pending-timeout');
 const job={id:'native-timeout',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇'};let calls=0;
 const result=await runPaperCatalogQuery(job,{relationTimeoutMs:10,getKnowledgeCards:async()=>({cards:[direct,uncertain],pending:[]}),generate:async()=>{calls++;throw Object.assign(new Error('The operation was aborted due to timeout'),{name:'TimeoutError'});}},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(calls,1);assert.equal(result.partial,true);assert.match(result.answer,/Study direct-timeout/);assert.match(result.answer,/尚待核查/);assert.match(result.answer,/超时/);
});
test('OCR whitespace and ligature differences do not invalidate a source-bound quote',()=>{
 const source=selectReactionEvidence([card('In this study, the esterification of levulinic acid with ethanol was investigated.','ocr')],localEntityPlan('Which papers study levulinic acid and ethanol?')).sources[0];
 const output={matches:[{sourceId:source.id,status:'confirmed',origin:'this-study',relationStatus:'same-experiment',participants:[{entityId:'levulinic-acid',unitId:source.evidenceUnits[0].unitId,mention:'levulinic acid',role:'acid'},{entityId:'ethanol',unitId:source.evidenceUnits[0].unitId,mention:'ethanol',role:'alcohol'}],evidence:[{unitId:source.evidenceUnits[0].unitId,quote:'In this study, the esterification of levulinic\nacid with ethanol was investigated.'}],explanation:'same experiment'}]};
 assert.equal(validateReactionPairs(output,[source],localEntityPlan('Which papers study levulinic acid and ethanol?'))[0].status,'confirmed');
});
test('legacy co-occurrence caches are ignored and new source bindings must be verified',async()=>{
 const c=card('We studied benzoic acid with ethanol as a model reaction.');const s=selectReactionEvidence([c],plan).sources[0];
 const job={id:'cache-version',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇'};let calls=0;
 const result=await runPaperCatalogQuery(job,{getKnowledgeCards:async()=>({cards:[c],pending:[]}),readCardAssessments:async()=>[{chunk_set_id:c.setId,result:{status:'confirmed',quote:'old',chunkId:'CD'}}],generate:async()=>{calls++;return {output:{matches:[pair(s)]},usage:{input_tokens:10,output_tokens:10}};}},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(calls,1);assert.equal(result.knowledgeCards.reusedAssessments,0);assert.equal(result.citations.length,1);
});
