import test from 'node:test';
import assert from 'node:assert/strict';
import {buildChatContextMemory} from '../src/services/chat-context-memory.mjs';
import {lightPlanningContext} from '../src/services/research-chat-service.mjs';
import {selectProjectMemories,protectedProjectMemoryBinding} from '../src/repositories/research-memory-policy.mjs';
test('older exact constraints survive long chats with original message references',()=>{
 const prior=Array.from({length:40},(_,i)=>({id:`J${i}`,sequence:i+1,state:'completed',message:i===0?'不要使用酸性离子液体。':'请比较催化剂循环结果。',result:{answer:'Background discussion. '.repeat(100)}}));
 const memory=buildChatContextMemory(prior,'继续比较');
 assert.ok(memory.context.protectedStatements.some(s=>s.content==='不要使用酸性离子液体。'&&s.sourceId==='J0:user'));
 assert.ok(memory.metrics.selectedTokens<memory.metrics.historyTokens);
 const plan=lightPlanningContext({conversationMemory:memory.context,history:[],researcherMessage:'继续比较'});
 assert.ok(plan.conversationMemory.protectedStatements.length);assert.ok(plan.history.every(m=>prior.some(j=>j.message===m.content||j.result.answer===m.content)));
});
test('incremental summary preserves earlier sources when only a new window is loaded',()=>{
 const old=buildChatContextMemory([{id:'old',sequence:1,message:'Only use ethanol.',state:'completed'}],'ethanol');
 const next=buildChatContextMemory([{id:'new',sequence:30,message:'Continue comparison.',state:'completed'}],'continue',old);
 assert.equal(next.entries.length,2);assert.equal(next.throughSequence,30);assert.equal(next.entries[0].content,'Only use ethanol.');
});
test('later researcher corrections supersede earlier constraints while retaining original history',()=>{
 const memory=buildChatContextMemory([{id:'J1',sequence:1,message:'Only use ethanol.',result:{answer:'not evidence'}},{id:'J2',sequence:2,message:'Correction: use methanol instead of ethanol.',result:{answer:'not evidence'}}],'continue');
 const old=memory.context.protectedStatements.find(s=>/Only use ethanol/.test(s.content)),latest=memory.context.protectedStatements.find(s=>/methanol/.test(s.content));assert.equal(old.status,'superseded');assert.equal(old.supersededBy,latest.sourceId);assert.equal(latest.status,'active');assert.equal(memory.entries.length,4);assert.equal(memory.context.authority.includes('navigation-only'),true);
});
test('a solvent correction cannot revoke an unrelated catalyst prohibition through common words',()=>{
 const memory=buildChatContextMemory([{id:'ban',sequence:1,message:'Do not use catalyst X.'},{id:'old',sequence:2,message:'Only use ethanol.'},{id:'new',sequence:3,message:'Correction: use methanol instead of ethanol.'}],'continue');
 assert.equal(memory.context.protectedStatements.find(s=>s.sourceId==='ban:user').status,'active');
 assert.equal(memory.context.protectedStatements.find(s=>s.sourceId==='old:user').status,'superseded');
});
test('an explicit replacement works without the word correction, while a ban on replacement does not change the setting',()=>{
 const old={id:'J1',sequence:1,message:'Only use ethanol.'};
 const changed=buildChatContextMemory([old,{id:'J2',sequence:2,message:'Replace ethanol with methanol.'}],'continue');assert.equal(changed.context.protectedStatements[0].status,'superseded');
 const retained=buildChatContextMemory([old,{id:'J2',sequence:2,message:'Do not replace ethanol with methanol.'}],'continue');assert.equal(retained.context.protectedStatements[0].status,'active');
});
test('retry state replaces the old interrupted answer and never grants automatic permission for a cancelled task',()=>{
 const old=buildChatContextMemory([{id:'J1',sequence:1,state:'failed',message:'Compare the first set.',result:{answer:'Incomplete response'}},{id:'J2',sequence:2,state:'cancelled',message:'Search the second set.'}],'continue');
 assert.equal(old.context.recentMessages.find(m=>m.role==='assistant').partial,true);
 const restored=buildChatContextMemory([{id:'J1',sequence:1,state:'completed',message:'Compare the first set.',result:{answer:'Completed comparison.'}}],'continue',old);
 assert.deepEqual(restored.context.pendingRequests.map(p=>p.sourceId),['J2:user']);assert.equal(restored.context.pendingRequests[0].resumePolicy,'requires-new-user-request');
 assert.ok(!restored.context.recentMessages.some(m=>m.content==='Incomplete response'));
});
test('Chinese group names, repeats and cleaning scope cannot be silently merged',()=>{
 for(const [old,next] of [['第一组温度必须为80°C。','更正：第二组温度改为60°C。'],['R1重复1温度必须为80°C。','更正：R1重复2温度改为60°C。'],['A组温度必须为80°C。','更正：B组温度改为60°C。'],['The control group temperature must be 80°C.','Correction: set the test group temperature to 60°C.'],['The cleaning solvent must be ethanol.','Correction: set the reaction solvent to methanol.']]){
  const memory=buildChatContextMemory([{id:'old',sequence:1,message:old},{id:'new',sequence:2,message:next}],'continue');assert.equal(memory.context.protectedStatements.find(s=>s.sourceId==='old:user').status,'active',old);
 }
});
test('all active project goals and constraints survive count, character and light-context pressure verbatim',()=>{
 const constraints=Array.from({length:42},(_,i)=>({id:`V${i}`,memoryId:`M${i}`,version:1,category:i===0?'goal':'constraint',evidenceType:'user-confirmed',status:'active',content:`Group ${i} constraint. `+'背景说明。'.repeat(140)+` END-${i}: 不允许改变原始测量单位。`,createdAt:'2026-09-01'}));
 const optional=Array.from({length:12},(_,i)=>({memoryId:`OPTIONAL-${i}`,version:1,category:'decision',evidenceType:'hypothesis',status:'active',content:'Unrelated suggestion. '.repeat(100),createdAt:'2026-09-02'}));
 const selected=selectProjectMemories([...optional,...constraints],'continue',1000);assert.equal(selected.length,42);for(const c of constraints)assert.equal(selected.find(s=>s.memoryId===c.memoryId)?.content,c.content);
 const light=lightPlanningContext({projectMemory:selected,relatedProjectHistory:[{id:'OLD',answer:'Old discussion '.repeat(1000)}],literature:Array.from({length:60},(_,i)=>({id:`D${i}`,title:'Title '.repeat(50)})),researcherMessage:'继续规划'});
 assert.equal(light.projectMemory.length,42);assert.equal(light.projectMemoryCoverage.protectedCount,42);for(const c of constraints)assert.equal(light.projectMemory.find(s=>s.memoryId===c.memoryId)?.content,c.content);
 assert.equal(protectedProjectMemoryBinding(constraints).hash,protectedProjectMemoryBinding([...constraints].reverse()).hash);
 for(const changed of [{...constraints[0],version:2},{...constraints[0],status:'resolved'},{...constraints[0],content:'Changed goal'}])assert.notEqual(protectedProjectMemoryBinding(constraints).hash,protectedProjectMemoryBinding([changed,...constraints.slice(1)]).hash);
});
test('optional long notes are marked partial and never promoted to protected constraints',()=>{
 const item={memoryId:'OPTIONAL',version:1,category:'decision',status:'active',evidenceType:'hypothesis',content:'Speculative note '.repeat(80)},light=lightPlanningContext({projectMemory:[item],researcherMessage:'Explain'});
 assert.equal(light.projectMemory[0].truncated,true);assert.equal(light.projectMemory[0].evidenceType,'hypothesis');assert.equal(light.projectMemoryCoverage.protectedCount,0);assert.equal(light.projectMemory[0].content.length,500);
});
