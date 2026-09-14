import test from 'node:test';
import assert from 'node:assert/strict';
import {paperProjectConstraints} from '../src/services/paper-project-constraints.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
import {protectedProjectMemoryBinding} from '../src/repositories/research-memory-policy.mjs';
import {bindPaperScope,validateSavedPaperScope,retainedPaperScopeForContextReset} from '../src/services/paper-scope-policy.mjs';
const job={id:'J',projectId:'P',message:'Analyze imported papers',purpose:'research',sourceMode:'imported'};
const item={id:'V1',memoryId:'M1',version:1,category:'constraint',evidenceType:'user-confirmed',status:'active',content:'Background. '.repeat(60)+'Only ethanol may be proposed for our experiment.'};
test('paper project constraints preserve long manual text and bind cached work to the current set',async()=>{
 let items=[item];const deps={getProjectConstraints:async()=>({items,binding:protectedProjectMemoryBinding(items)})},budget=createChatBudgetRuntime(job);
 const first=await paperProjectConstraints(job,deps,budget);assert.equal(first.context.projectMemory[0].content,item.content);assert.match(first.context.projectMemoryInstructions,/must not alter quoted paper facts/);assert.equal(budget.snapshot.projectConstraintBinding.count,1);
 const resumed=createChatBudgetRuntime({...job,resumeState:structuredClone(budget.snapshot)});assert.equal((await paperProjectConstraints(job,deps,resumed)).context.projectMemory[0].content,item.content);
 items=[{...item,version:2,content:'Only methanol may be proposed.'}];await assert.rejects(first.verify(),{code:'PROJECT_MEMORY_CHANGED'});await assert.rejects(paperProjectConstraints(job,deps,resumed),{code:'PROJECT_MEMORY_CHANGED'});
});
test('unbound legacy paper calls cannot adopt new project requirements without refreshing their cached analysis',async()=>{
 const budget=createChatBudgetRuntime({...job,resumeState:{version:2,observations:{},calls:{old:{result:{output:{}}}}}});
 await assert.rejects(paperProjectConstraints(job,{getProjectConstraints:async()=>({items:[item],binding:protectedProjectMemoryBinding([item])})},budget),{code:'PROJECT_MEMORY_CHANGED'});
 const empty=await paperProjectConstraints(job,{getProjectConstraints:async()=>({items:[],binding:protectedProjectMemoryBinding([])})},createChatBudgetRuntime({...job,resumeState:{version:2,observations:{},calls:{old:{result:{output:{}}}}}}));assert.deepEqual(empty.context.projectMemory,[]);
});
test('resetting derived context preserves the original paper selection and never adds later documents',()=>{
 const message='只读第一篇',documents=[{id:'D1',title:'First',sha256:'a'.repeat(64)},{id:'D2',title:'Second',sha256:'b'.repeat(64)}],paperScope=bindPaperScope('P',message,{mode:'selected',documentIds:['D1'],excludeDocumentIds:[],scopeQuote:message},documents);
 const snapshot={paperScope,mixedPaperScope:{documentIds:['D1']},calls:{old:{output:{answer:'Old analysis'}}}};
 for(const reason of ['PROJECT_COMPUTATION_CHANGED','PROJECT_MEMORY_CHANGED','PROGRAM_EXPERIENCE_CHANGED','PROJECT_RESULT_CHANGED','PAPER_SOURCE_CHANGED','PROJECT_STRUCTURE_CHANGED','PROJECT_IMAGE_LEAD_CHANGED']){
  const retained=retainedPaperScopeForContextReset(snapshot,reason);assert.equal(retained.calls,undefined);assert.deepEqual(retained.paperScope.documentIds,['D1']);assert.deepEqual(validateSavedPaperScope(retained.paperScope,'P',message,[...documents,{id:'D3',title:'Later import'}]).map(d=>d.id),['D1']);
  assert.throws(()=>validateSavedPaperScope(retained.paperScope,'P',message,documents.slice(1)),{code:'PAPER_SOURCE_CHANGED'});retained.paperScope.documentIds.push('D3');assert.deepEqual(snapshot.paperScope.documentIds,['D1'],'Reset metadata does not mutate the saved scope');
 }
 assert.deepEqual(retainedPaperScopeForContextReset(snapshot,'UNRELATED'),{});
});
