import test from 'node:test';
import assert from 'node:assert/strict';
import {paperScopeSchema,paperScopeResolutionSchema,paperScopeModel,withPaperScopeInventory,resolvePaperScope,paperScopeInventory,bindPaperScope,validateSavedPaperScope,retainedPaperScopeForContextReset} from '../src/services/paper-scope-policy.mjs';
import {validateValueAgainstJsonSchema} from '../../agent/src/tool-proxy.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {runPaperCatalogQuery} from '../src/services/paper-catalog-query.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
const docs=[1,2,3].map(i=>({id:`D${i}`,title:`Study ${i}`,sha256:`hash-${i}`,linkedToProject:true,lifecycleStatus:'active'}));
const prior=[{id:'OLD',sequence:1,state:'completed',message:'Compare the studies.',result:{answer:'Study 2 [S2], then Study 1 [S1].',citations:[{id:'S1',documentId:'D1',title:'Study 1'},{id:'S2',documentId:'D2',title:'Study 2'}]}}];
const selection=(mode,documentIds=[],excludeDocumentIds=[],scopeQuote='只看前面第二篇')=>({mode,documentIds,excludeDocumentIds,scopeQuote});
const row=i=>({id:`C${i}`,document_id:`D${i}`,chunk_set_id:`SET${i}`,extraction_id:`E${i}`,title:`Study ${i}`,eligible:true,kind:'paragraph',ordinal:0,rank:4-i,retrieval_text:`Study ${i} used an external calibration curve to quantify concentration.`,source_objects:{locators:[{pageNumber:1}]},members:[],issues:[]});
test('model scope schemas allow only active project identities and do not mutate global schemas',()=>{
 const schema=withPaperScopeInventory(paperScopeResolutionSchema,[...docs,{id:'FOREIGN',linkedToProject:false},{id:'ARCHIVED',lifecycleStatus:'archived'}]).schema;
 validateValueAgainstJsonSchema({paperScope:selection('selected',['P1'])},schema);
 for(const id of ['D1','FOREIGN','ARCHIVED','P4','D1-spliced'])assert.throws(()=>validateValueAgainstJsonSchema({paperScope:selection('selected',[id])},schema));
 const empty=withPaperScopeInventory(paperScopeResolutionSchema,[]).schema;
 validateValueAgainstJsonSchema({paperScope:selection('all')},empty);
 assert.throws(()=>validateValueAgainstJsonSchema({paperScope:selection('selected',['D1'])},empty));
 assert.equal(paperScopeSchema.properties.documentIds.items.enum,undefined);
});
test('a spliced identity is corrected once from the original inventory, without fuzzy substitution',async()=>{
 const original=selection('selected',['D1','D2-spliced']);let count=0;
 const scope=await resolvePaperScope({projectId:'P',message:'只看前面第二篇',selection:original,documents:docs,resolve:async(stage,schema,context)=>{
  count++;assert.equal(stage,'repair');assert.deepEqual(context.previousSelection,original);
  assert.deepEqual(schema.schema.properties.paperScope.properties.documentIds.items.enum,['P1','P2','P3']);
  return {paperScope:selection('selected',['D1','D2'])};
 }});
 assert.equal(count,1);assert.deepEqual(scope.documentIds,['D1','D2']);assert.deepEqual(original.documentIds,['D1','D2-spliced']);
});
test('short references map deterministically to real IDs for a 100-paper inventory',async()=>{
 const inventory=Array.from({length:100},(_,i)=>({id:`LIT-${i}-long-stored-identity`,title:`Paper ${i}`}));
 const view=paperScopeInventory(inventory);
 assert.equal(view.documents[99].scopeRef,'P100');
 const output={paperScope:selection('selected',['P1','P100'],['P2'])};
 const invoke=paperScopeModel(async request=>{
  validateValueAgainstJsonSchema(output,request.outputSchema.schema);
  return {output,usage:{input_tokens:100,output_tokens:30}};
 },inventory);
 const result=await invoke({outputSchema:paperScopeResolutionSchema});
 assert.deepEqual(result.output.paperScope.documentIds,[inventory[0].id,inventory[99].id]);
 assert.deepEqual(result.output.paperScope.excludeDocumentIds,[inventory[1].id]);
 assert.deepEqual(output.paperScope.documentIds,['P1','P100']);
 const bound=bindPaperScope('P','只看前面第二篇',result.output.paperScope,inventory);
 assert.deepEqual(validateSavedPaperScope(bound,'P','只看前面第二篇',[...inventory].reverse()).map(d=>d.id).sort(),bound.documentIds);
});
test('over-budget retained model outputs are decoded before their checkpoint is reused',async()=>{
 const error=Object.assign(new Error('budget'),{completedResult:{output:{paperScope:selection('selected',['P2'])}}});
 const invoke=paperScopeModel(async()=>{throw error;},docs);
 await assert.rejects(invoke({outputSchema:paperScopeResolutionSchema}),e=>e.completedResult.output.paperScope.documentIds[0]==='D2');
});
test('failed scope repair never widens selection, drops identities or exclusions, or loops',async()=>{
 const original=selection('selected',['D1','UNKNOWN'],['D3']);
 for(const repaired of [selection('all'),selection('selected',['D1'],['D3']),selection('selected',['D2','D3'],['D1']),selection('selected',['D1','D2']),selection('selected',['D1','STILL-UNKNOWN'],['D3']),selection('selected',['D1','D2'],['D3'],'invented quote'),selection('unresolved'),null]){
  let attempts=0;
  const result=await resolvePaperScope({projectId:'P',message:'只看前面第二篇',selection:original,documents:docs,resolve:async()=>{attempts++;return {paperScope:repaired};}});
  assert.equal(attempts,1);assert.equal(result.unresolved,true);
 }
});
test('scope recovery respects cancellation and propagates provider and budget errors',async()=>{
 const options={projectId:'P',message:'只看前面第二篇',selection:selection('selected',['UNKNOWN']),documents:docs};
 const controller=new AbortController();controller.abort();
 await assert.rejects(resolvePaperScope({...options,signal:controller.signal,resolve:()=>assert.fail('Cancelled repair')}),{name:'AbortError'});
 for(const code of ['CHAT_BUDGET_REQUIRED','MODEL_PROVIDER_REJECTED'])await assert.rejects(resolvePaperScope({...options,resolve:()=>{throw Object.assign(new Error('fixture'),{code});}}),{code});
});
test('prior-paper ordinals follow actual answer citations, retaining unavailable identities without renumbering',()=>{
 const context=paperScopeInventory(docs,prior);assert.deepEqual(context.previousPaperMentions.map(p=>p.documentId),['D2','D1']);
 const missing=paperScopeInventory(docs.filter(d=>d.id!=='D2'),prior);assert.equal(missing.previousPaperMentions[0].available,false);assert.equal(missing.previousPaperMentions[1].ordinal,2);
 const grouped=paperScopeInventory(docs,[{...prior[0],result:{...prior[0].result,answer:'Example `[S1]`. Actual sources [S2, S1].'}}]);assert.deepEqual(grouped.previousPaperMentions.map(p=>p.documentId),['D2','D1']);
});
test('selected, excluded and empty scopes freeze identities and cannot widen or cross projects on resume',()=>{
 const scoped=bindPaperScope('P','只看前面第二篇',selection('selected',['D1']),docs);assert.deepEqual(scoped.documentIds,['D1']);
 assert.deepEqual(validateSavedPaperScope(scoped,'P','只看前面第二篇',[...docs,{id:'D4'}]).map(d=>d.id),['D1']);
 for(const changed of [docs.filter(d=>d.id!=='D1'),docs.map(d=>d.id==='D1'?{...d,sha256:'changed'}:d)])assert.throws(()=>validateSavedPaperScope(scoped,'P','只看前面第二篇',changed),{code:'PAPER_SOURCE_CHANGED'});
 assert.throws(()=>validateSavedPaperScope(scoped,'OTHER','只看前面第二篇',docs),{code:'PAPER_SOURCE_CHANGED'});
 assert.throws(()=>bindPaperScope('P','只看前面第二篇',selection('selected',[]),docs),{code:'PAPER_SCOPE_INVALID'});
 assert.throws(()=>bindPaperScope('P','只看前面第二篇',selection('selected',['FOREIGN']),docs),{code:'PAPER_SCOPE_INVALID'});
 const empty=bindPaperScope('P','排除全部论文',selection('all',[],['D1','D2','D3'],'排除全部论文'),docs);assert.deepEqual(empty.documentIds,[]);assert.deepEqual(validateSavedPaperScope(empty,'P','排除全部论文',[...docs,{id:'NEW'}]),[]);
});
test('attachment fallback is narrow, but an explicit whole-library or exclusion selection is respected',()=>{
 assert.deepEqual(bindPaperScope('P','Read the attachment.',null,docs,{attachmentDocumentIds:['D1']}).documentIds,['D1']);
 assert.deepEqual(bindPaperScope('P','Read all papers.',selection('all',[],[],'Read all papers.'),docs,{attachmentDocumentIds:['D1']}).documentIds,['D1','D2','D3']);
 assert.deepEqual(bindPaperScope('P','Exclude this attached paper.',selection('all',[],['D1'],'Exclude this attached paper.'),docs,{attachmentDocumentIds:['D1']}).documentIds,['D2','D3']);
});
function engine(scope,overrides={}){
 const job={id:'J',projectId:'P',sequence:2,purpose:'research',sourceMode:'imported',onlineAllowed:false,language:'zh',attachmentIds:[],message:'只看前面第二篇'};
 const calls=[],requests=[];
 const deps={getChatState:async()=>({documents:docs,jobs:prior,intake:{fields:{}}}),progress:async()=>{},retrieveChunks:async(p,r)=>{requests.push(r);return [row(3),row(2),row(1)];},generate:async({outputSchema,context})=>{
  calls.push(outputSchema.name);
  if(outputSchema.name.includes('plan'))return {output:{dimensions:['calibration'],queries:['external calibration'],paperScope:scope}};
  if(outputSchema.name.includes('evidence_batch')){assert.ok(context.sources.every(s=>s.documentId==='D1'));return {output:{facts:context.sources.map(s=>({sourceId:s.id,dimension:'calibration',claim:'Calibration was used.',quote:s.text,stance:'context',conditions:''})),paperReviews:context.sources.map(s=>({documentId:s.documentId,sourceId:s.id,quote:s.text,relevance:'methodological',reason:'Calibration method.',nextSections:[]})),limitations:[]}};}
  return {output:{gaps:[],nextReads:[],researchNotes:''}};
 },...overrides};return {job,deps,calls,requests};
}
test('deep reading filters adverse adapter output before selection and sends only scoped sources to the model',async()=>{
 const f=engine(selection('selected',['D1']));const result=await executeChatWorkflow(f.job,f.deps);
 assert.ok(f.requests.length);assert.ok(f.requests.every(r=>r.documentIds.every(id=>id==='D1')));assert.deepEqual(result.paperScope.documentIds,['D1']);assert.ok(result.citations.every(c=>c.documentId==='D1'));
});
test('deep analysis repairs a retained invalid plan and reuses the repair after interruption',async()=>{
 const f=engine(selection('selected',['SPLICED']));let checkpoint,repairs=0;
 const generate=f.deps.generate;
 f.deps.generate=async input=>{
  if(input.outputSchema.name==='paper_document_scope_v1'){repairs++;return {output:{paperScope:selection('selected',['P1'])}};}
  return generate(input);
 };
 f.deps.checkpointExecution=async s=>{checkpoint=structuredClone(s);};
 const legacy={schema:'research_chat_plan_v2',result:{output:{paperScope:selection('selected',['SPLICED']),researchDimensions:['calibration'],queries:['external calibration']}}};
 const job={...f.job,resumeState:{version:2,calls:{1:legacy},observations:{}}};
 await assert.rejects(executeChatWorkflow(job,{...f.deps,retrieveChunks:async()=>{throw new Error('fixture interruption');}}),/fixture interruption/);
 assert.equal(repairs,1);assert.deepEqual(checkpoint.paperScope.documentIds,['D1']);
 const result=await executeChatWorkflow({...job,resumeState:checkpoint},f.deps);
 assert.equal(repairs,1);assert.deepEqual(result.paperScope.documentIds,['D1']);
 assert.ok(f.requests.every(r=>r.documentIds.every(id=>id==='D1')));
});
test('invalid correction produces clarification before any document retrieval',async()=>{
 const f=engine(selection('selected',['SPLICED']));
 const generate=f.deps.generate;
 f.deps.generate=async input=>input.outputSchema.name==='paper_document_scope_v1'?{output:{paperScope:selection('all')}}:generate(input);
 const result=await executeChatWorkflow(f.job,f.deps);
 assert.equal(result.scopeClarification,true);assert.equal(f.requests.length,0);
});
test('unresolved and fully excluded scopes do not retrieve anything',async()=>{
 for(const scope of [selection('unresolved'),selection('all',[],['D1','D2','D3'])]){
  const f=engine(scope,{retrieveChunks:()=>assert.fail('No retrieval for empty/unresolved scope')});const result=await executeChatWorkflow(f.job,f.deps);assert.equal(f.calls.length,1);assert.equal(result.searchExecution.localAttempts,0);assert.equal(result.citations.length,0);
 }
});
test('a changed selected file rejects checkpoint reuse before any further model or retrieval work',async()=>{
 const f=engine(selection('selected',['D1']));let saved;
 f.deps.checkpointExecution=async s=>{saved=s;};await executeChatWorkflow(f.job,f.deps);
 assert.ok(saved.paperScope);
 await assert.rejects(executeChatWorkflow({...f.job,resumeState:saved},{...f.deps,getChatState:async()=>({documents:docs.filter(d=>d.id!=='D1'),jobs:prior}),generate:()=>assert.fail('No model after scope change'),retrieveChunks:()=>assert.fail('No retrieval after scope change')}),{code:'PAPER_SOURCE_CHANGED'});
});
test('catalog lookup honors the saved subset before reading cards and does not mutate a shared card cache',async()=>{
 const job={id:'CAT',projectId:'P',message:'只看前面第二篇',language:'zh'},budget=createChatBudgetRuntime(job);budget.snapshot.paperScope=bindPaperScope('P',job.message,selection('selected',['D1']),docs);
 const cards=docs.map((d,i)=>({documentId:d.id,setId:`SET${i+1}`,extractionId:`E${i+1}`,title:d.title,excerpts:[{chunkId:`C${i+1}`,text:row(i+1).retrieval_text,pages:[1]}]})),library={cards,pending:[]};
 const result=await runPaperCatalogQuery(job,{getChatState:async()=>({documents:docs,jobs:prior}),getKnowledgeCards:async(p,ids)=>{assert.deepEqual(ids,['D1']);return library;},generate:async({outputSchema,context})=>({output:outputSchema.name.includes('routing')?{kind:'topic',terms:['calibration'],entities:[]}:{matches:context.sources.map(s=>({sourceId:s.id,status:'confirmed',quote:s.text,explanation:'Calibration.'}))}})},null,budget,'lookup');
 assert.equal(library.cards.length,3);assert.ok(result.citations.every(c=>c.documentId==='D1'));assert.deepEqual(result.paperScope.documentIds,['D1']);
});
test('a scoped structure request resolves paper identities before project-wide structure lookup',async()=>{
 const f=engine(selection('selected',['D1'])),job={...f.job,purpose:'auto',sourceMode:undefined,message:'只在前面第二篇中搜索 SMILES: CCO'};
 const result=await executeChatWorkflow(job,{...f.deps,loadState:async()=>({project:{id:'P',name:'Fixture'},evidence:[],hypotheses:[],experimentResults:[],reactions:[]}),getChatState:async()=>({documents:docs,jobs:prior,files:[],legacyMessages:[],intake:{fields:{},mode:'started'}}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),structureSearch:{candidates:()=>assert.fail('Resolve paper scope before reading structure candidates'),paperCandidates:()=>assert.fail('No unscoped paper structures')},generate:async input=>input.outputSchema.name==='research_chat_plan_v2'?{output:{intent:'analysis',intentQuote:job.message,materialScope:'papers',retrievalScope:'project',queries:['calibration'],researchDimensions:['calibration'],paperScope:selection('selected',['D1'],[],job.message),fileIds:[]}}:f.deps.generate(input)});
 assert.deepEqual(result.paperScope.documentIds,['D1']);assert.ok(f.requests.every(r=>r.documentIds.every(id=>id==='D1')));
});

function mixedEngine({purpose='auto',scope=selection('selected',['D1'])}={}){
 const job={id:'MIX',projectId:'P',sessionId:'SESSION',sequence:2,purpose,sourceMode:'imported',onlineAllowed:false,language:'zh',attachmentIds:['CSV','PDF2'],message:'只看前面第二篇，与这次上传的 CSV 数据比较。'};
 const files=[{id:'CSV',kind:'data',filename:'measurements.csv'},{id:'PDF2',kind:'literature',documentId:'D2',filename:'excluded.pdf'}];
 let currentDocs=docs.map(d=>({...d,status:'ready',pageCount:1})),saved,finalCalls=0;
 const readIds=[],queries=[],modelContexts=[];
 const deps={loadState:async()=>({project:{id:'P',name:'Fixture'}}),getChatState:async()=>({documents:currentDocs,files,jobs:prior,legacyMessages:[],intake:{fields:{},mode:'started'}}),
  retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},checkpointExecution:async s=>{saved=structuredClone(s);},
  fileInputs:async(p,selected)=>({images:[],documents:selected.some(f=>f.id==='CSV')?[{id:'CSV',filename:'measurements.csv',text:'sample,value\nTEST,42\nSIMULATED INPUT'}]:[]}),
  searchLocal:()=>assert.fail('Do not search all documents then filter'),searchDense:()=>assert.fail('Do not rank the global page pool'),
  retrieveChunks:async(p,r)=>{queries.push(r);assert.deepEqual(r.documentIds,['D1']);return {rows:[row(3),row(2),row(1)]};},
  readSpan:async(p,id)=>{readIds.push(id);assert.equal(id,'D1');return {sourceSpan:{documentTitle:'Study 1',textContent:row(1).retrieval_text}};},
  documentText:async id=>{assert.equal(id,'D1');return [];},
  generate:async({outputSchema,context})=>{
   modelContexts.push(context);
   const common={answer:'对照所选论文与模拟数据，测量口径仍需核对。',researchNotes:'',citationIds:[],nextQueries:[],briefUpdates:[],projectMemoryUpdates:[],nextBriefQuestions:[]};
   if(outputSchema.name==='research_chat_plan_v2')return {output:{...common,intent:'analysis',intentQuote:job.message,retrievalScope:'project',materialScope:'mixed',paperScope:{...scope,scopeQuote:job.message},fileIds:['CSV','PDF2'],queries:['external calibration'],researchDimensions:['calibration']}};
   if(outputSchema.name.includes('selection')||outputSchema.name.includes('screening'))return {output:{candidateIds:context.candidates.map(c=>c.candidateId),decisions:[]}};
   if(outputSchema.name.includes('review')||outputSchema.name.includes('coverage'))return {output:{coverage:[{dimension:'calibration',status:'supported',note:'A method excerpt.',sourceIds:context.sources.filter(s=>s.kind==='full-text').map(s=>s.id)}],readRequests:[],followPaperIds:[],nextQueries:[],sufficient:true,reason:'Selected excerpt checked.'}};
   finalCalls++;assert.ok(context.attachedData.some(d=>d.id==='CSV'&&d.text.includes('SIMULATED INPUT')));
   assert.ok(context.sources.every(s=>!s.documentId||s.documentId==='D1'));
   return {output:{...common,citationIds:context.sources.filter(s=>s.documentId==='D1').map(s=>s.id)}};
  },
 };
 return {job,deps,readIds,queries,modelContexts,get saved(){return saved;},get finalCalls(){return finalCalls;},setDocuments:d=>{currentDocs=d;}};
}
for(const purpose of ['auto','research'])test(`mixed ${purpose} routing retains CSV data and restricts retrieval before ranking despite an excluded attached PDF`,async()=>{
 const f=mixedEngine({purpose}),result=await executeChatWorkflow(f.job,f.deps);
 assert.deepEqual(result.paperScope.documentIds,['D1']);assert.ok(f.queries.length);assert.ok(f.readIds.length);assert.ok(f.finalCalls);assert.ok(result.citations.some(c=>c.documentId==='D1'));assert.ok(!result.citations.some(c=>c.documentId==='D2'));
 assert.equal(f.saved.mixedPaperScope,true);
 const before=f.queries.length;
 f.setDocuments([...docs.map(d=>({...d,status:'ready',pageCount:1})),{id:'NEW',title:'Newly imported'}]);
 const resumed=await executeChatWorkflow({...f.job,resumeState:f.saved},{...f.deps,generate:()=>assert.fail('Reuse completed model steps')});
 assert.deepEqual(resumed.paperScope.documentIds,['D1']);assert.equal(f.queries.length,before);
 f.setDocuments(docs.filter(d=>d.id!=='D1'));
 await assert.rejects(executeChatWorkflow({...f.job,resumeState:f.saved},{...f.deps,generate:()=>assert.fail('Stop before model work')}),{code:'PAPER_SOURCE_CHANGED'});
});
test('chat planner recovery does not shift later mixed-workflow checkpoints on resume',async()=>{
 const f=mixedEngine({scope:selection('selected',['SPLICED'])}),generate=f.deps.generate;let repairs=0;
 f.deps.generate=async input=>{
  if(input.outputSchema.name==='paper_document_scope_v1'){repairs++;return {output:{paperScope:selection('selected',['P1'],[],f.job.message)},usage:{input_tokens:10,output_tokens:10}};}
  if(input.outputSchema.name==='research_chat_plan_v2')assert.deepEqual(input.outputSchema.schema.properties.paperScope.properties.documentIds.items.enum,['P1','P2','P3']);
  return generate(input);
 };
 const result=await executeChatWorkflow(f.job,f.deps);
 assert.equal(repairs,1);assert.deepEqual(result.paperScope.documentIds,['D1']);
 const saved=f.saved;assert.ok(saved.calls['paper-scope:repair:v1']);
 assert.deepEqual(saved.calls['paper-scope:repair:v1'].result.output.paperScope.documentIds,['D1']);
 f.setDocuments([...docs].reverse());
 const resumed=await executeChatWorkflow({...f.job,resumeState:saved},{...f.deps,generate:()=>assert.fail('Retained model work must be reused')});
 assert.deepEqual(resumed.paperScope.documentIds,['D1']);
 assert.equal(resumed.budgetUsage.tokens,result.budgetUsage.tokens);
});
test('catalog scope resolution repairs invalid model identities before loading paper cards',async()=>{
 const job={id:'CAT',projectId:'P',message:'只看前面第二篇',language:'zh',sequence:2},budget=createChatBudgetRuntime(job);let scopes=0,loaded=0;
 const result=await runPaperCatalogQuery(job,{
  getChatState:async()=>({documents:docs,jobs:prior}),
  getKnowledgeCards:async(p,ids)=>{loaded++;assert.deepEqual(ids,['D1']);return {cards:[],pending:[]};},
  generate:async({outputSchema})=>{
   assert.equal(outputSchema.name,'paper_document_scope_v1');scopes++;
   return {output:{paperScope:selection('selected',[scopes===1?'SPLICED':'P1'])}};
  }
 },null,budget,'overview');
 assert.equal(scopes,2);assert.equal(loaded,1);assert.deepEqual(result.paperScope.documentIds,['D1']);
});
test('an empty mixed paper scope still analyses the data attachment without retrieving any paper',async()=>{
 const f=mixedEngine({scope:selection('all',[],['D1','D2','D3'])});
 f.deps.retrieveChunks=()=>assert.fail('Empty scope must never mean all papers');
 const result=await executeChatWorkflow(f.job,f.deps);
 assert.deepEqual(result.paperScope.documentIds,[]);assert.equal(f.readIds.length,0);assert.ok(f.finalCalls);assert.equal(result.citations.length,0);
});
test('explicit research can select an earlier data file without silently entering the paper-only shortcut',async()=>{
 const f=mixedEngine({purpose:'research'});f.job.attachmentIds=[];
 const result=await executeChatWorkflow(f.job,f.deps);
 assert.deepEqual(result.paperScope.documentIds,['D1']);assert.ok(f.finalCalls);assert.ok(f.queries.length);
});
test('mixed-scope publication rejects a selected document archived during the final model call',async()=>{
 const f=mixedEngine(),generate=f.deps.generate;
 f.deps.generate=async input=>{const result=await generate(input);if(f.finalCalls)f.setDocuments(docs.filter(d=>d.id!=='D1'));return result;};
 await assert.rejects(executeChatWorkflow(f.job,f.deps),{code:'PAPER_SOURCE_CHANGED'});
});
test('mixed analysis refreshes derived work after result or source changes without resolving different papers',async()=>{
 for(const reason of ['PROJECT_RESULT_CHANGED','PAPER_SOURCE_CHANGED','PROJECT_STRUCTURE_CHANGED','PROJECT_IMAGE_LEAD_CHANGED','GRAPH_SOURCE_CHANGED']){
  const f=mixedEngine();await executeChatWorkflow(f.job,f.deps);
  const reset={version:2,observations:{},calls:{},...retainedPaperScopeForContextReset(f.saved,reason)};
  assert.equal(reset.mixedPaperScope,true);
  f.setDocuments([...docs,{id:'NEW',title:'Later import',sha256:'new'}]);
  const generate=f.deps.generate,before=f.finalCalls;
  const result=await executeChatWorkflow({...f.job,resumeState:reset},{...f.deps,generate:async input=>{
   const value=await generate(input);
   // Replanning may suggest another document; the bound selection wins.
   if(input.outputSchema.name==='research_chat_plan_v2')value.output.paperScope=selection('selected',['D2'],[],f.job.message);
   return value;
  }});
  assert.ok(f.finalCalls>before);assert.deepEqual(result.paperScope.documentIds,['D1']);
  assert.ok(result.citations.every(c=>!c.documentId||c.documentId==='D1'));
  f.setDocuments(docs.map(d=>d.id==='D1'?{...d,sha256:'replacement'}:d));
  await assert.rejects(executeChatWorkflow({...f.job,resumeState:reset},{...f.deps,generate:()=>assert.fail('Changed originals stop before new model work')}),{code:'PAPER_SOURCE_CHANGED'});
 }
});
