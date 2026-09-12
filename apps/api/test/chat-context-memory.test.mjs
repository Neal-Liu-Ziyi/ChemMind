import test from 'node:test';
import assert from 'node:assert/strict';
import {buildChatContextMemory} from '../src/services/chat-context-memory.mjs';
import {lightPlanningContext} from '../src/services/research-chat-service.mjs';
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
