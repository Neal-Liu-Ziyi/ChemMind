import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
test('context reload rechecks interrupted jobs, retains far-end constraints and respects project/session scope',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_context_${crypto.randomBytes(8).toString('hex')}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);const url=new URL(server);url.pathname='/'+name;process.env.DATABASE_URL=url.href;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();}});
 await(await import('../apps/api/src/repositories/research-state-repository.mjs')).initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),chat=await import('../apps/api/src/services/research-chat-service.mjs'),store=await import('../apps/api/src/repositories/research-chat-repository.mjs'),memory=await import('../apps/api/src/services/chat-context-memory.mjs');
 const p=(await research.createResearchProject({name:'Context continuity fixture'})).project;
 const message='Compare the retained measurements in this source. '.repeat(80)+'Do not use catalyst X.';
 const first=await chat.submitChatMessage(p.id,{message,requestKey:'context-interrupted',onlineAllowed:false});let leased=await store.claimChatJob();assert.equal(leased.id,first.id);await store.finishChatJob(leased,null,'Synthetic interruption');
 for(let i=0;i<12;i++){await chat.submitChatMessage(p.id,{sessionId:first.sessionId,message:`Continue comparison ${i}.`,requestKey:`context-history-${i}`,onlineAllowed:false});leased=await store.claimChatJob();await store.finishChatJob(leased,{answer:'Retained discussion. '.repeat(60),kind:'answer',citations:[]});}
 const history=(await chat.getChatState(p.id,first.sessionId)).jobs,sequence=Math.max(...history.map(j=>j.sequence))+1,job={projectId:p.id,sessionId:first.sessionId,sequence,message:'Continue the unfinished comparison.'};
 const initial=await memory.loadChatContextMemory(job,history);assert.equal(initial.context.pendingRequests.find(r=>r.jobId===first.id).state,'failed');
 const saved=(await db.query('SELECT summary FROM chat_context_summaries WHERE project_id=$1 ORDER BY id DESC LIMIT 1',[p.id])).rows[0].summary;
 const pinned=saved.entries.find(e=>e.sourceId===`${first.id}:user`);assert.match(pinned.content,/Do not use catalyst X/);assert.ok(pinned.pendingExcerpt.startsWith('Compare the retained'));
 const restored=await memory.loadChatContextMemory({...job,sequence:sequence+1},[]);assert.ok(restored.context.protectedStatements.some(s=>s.content==='Do not use catalyst X.'));assert.equal(restored.context.pendingRequests.length,1);
 await store.controlChatJob(p.id,first.id,'retry');leased=await store.claimChatJob();assert.equal(leased.id,first.id);await store.finishChatJob(leased,{answer:'Completed retained comparison.',kind:'answer',citations:[]});
 const script=`import {loadChatContextMemory} from './apps/api/src/services/chat-context-memory.mjs';import {closeDatabase} from './apps/api/src/repositories/database.mjs';try{const m=await loadChatContextMemory(${JSON.stringify({...job,sequence:sequence+2})},[]);console.log(JSON.stringify(m.context));}finally{await closeDatabase();}`;
 const fresh=JSON.parse((await promisify(execFile)(process.execPath,['--input-type=module','-e',script],{cwd:process.cwd(),env:process.env,timeout:30000})).stdout);
 assert.equal(fresh.pendingRequests.length,0);assert.ok(fresh.protectedStatements.some(s=>s.content==='Do not use catalyst X.'));
 const other=(await research.createResearchProject({name:'Other context scope'})).project;
 assert.equal((await memory.loadChatContextMemory({...job,projectId:other.id},[])).entries.length,0);
 const session=await store.createChatSession(p.id);assert.equal((await memory.loadChatContextMemory({...job,sessionId:session.id},[])).entries.length,0);
 const projectMemory=await import('../apps/api/src/repositories/research-project-memory-repository.mjs');
 // Seed source-bound user notes in isolated storage, then manually correct a
 // long constraint. These are UI memory records, not inferred chat summaries.
 const constraints=Array.from({length:40},(_,i)=>`第${i+1}组条件。`+'保持记录完整。'.repeat(i===39?110:3)+`尾部约束-${i}：不得改变测量单位。`);
 for(let offset=0;offset<constraints.length;offset+=10){const submitted=await chat.submitChatMessage(p.id,{message:constraints.slice(offset,offset+10).join('\n'),requestKey:`memory-constraint-seed-${offset}`,onlineAllowed:false}),lease=await store.claimChatJob();assert.equal(lease.id,submitted.id);await store.finishChatJob(lease,{answer:'Constraints retained for fixture verification.',projectMemoryUpdates:constraints.slice(offset,offset+10).map(content=>({memoryId:'',expectedVersion:0,category:'constraint',evidenceType:'user-reported',status:'active',content,sourceRefs:[{kind:'user',id:`${lease.id}:user`,quote:content}],reuse:null,reason:'Isolated memory fixture.'}))});}
 const currentNotes=await projectMemory.getProjectMemory(p.id),long=currentNotes.items.find(m=>m.content===constraints[39]);assert.ok(long);
 const manual=await projectMemory.reviseProjectMemory(p.id,long.memoryId,{action:'edit',expectedVersion:long.version,content:constraints[39]+' 只允许乙醇，不允许甲醇。',evidenceType:'user-confirmed'});
 const request=await chat.submitChatMessage(p.id,{message:'按已保存的当前组别约束继续规划。',requestKey:'read-full-project-constraints',onlineAllowed:false,sessionId:session.id}),lease=await store.claimChatJob();assert.equal(lease.id,request.id);let checkpoint;
 const reply=await chat.executeChatWorkflow(lease,{checkpointExecution:async snapshot=>{checkpoint=structuredClone(snapshot);await store.checkpointChatExecution(lease,snapshot);},generate:async({context})=>{
  assert.equal(context.projectMemory.filter(m=>m.category==='constraint').length,40);assert.equal(context.projectMemory.find(m=>m.memoryId===manual.memoryId).content,manual.content);assert.equal(context.projectMemoryCoverage.protectedContentComplete,true);assert.equal(context.projectMemoryCoverage.protectedCount,40);
  return {usage:{input_tokens:100,output_tokens:20},output:{intent:'answer',intentQuote:request.message,materialScope:'none',retrievalScope:'none',queries:[],fileIds:[],answer:'按当前记录的约束规划，未执行实验。',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};
 }});assert.equal(checkpoint.projectConstraintBinding.count,40);
 const changed=await projectMemory.reviseProjectMemory(p.id,manual.memoryId,{action:'edit',expectedVersion:manual.version,content:'只允许甲醇，不允许乙醇。',evidenceType:'user-confirmed'});
 await assert.rejects(store.finishChatJob(lease,reply),{code:'PROJECT_MEMORY_CHANGED'});await store.finishChatJob(lease,null,'Fixture constraint changed before publication');
 await store.controlChatJob(p.id,lease.id,'retry');const retry=await store.claimChatJob();assert.equal(retry.id,lease.id);assert.equal(retry.resumeState.contextResetReason,'project-memory-changed');assert.deepEqual(retry.resumeState.calls,{});assert.equal(retry.resumeState.supersededCalls.length,1);
 const refreshed=await chat.executeChatWorkflow(retry,{generate:async({context})=>{assert.equal(context.projectMemory.find(m=>m.memoryId===changed.memoryId).content,changed.content);return {usage:{input_tokens:100,output_tokens:20},output:{intent:'answer',intentQuote:request.message,materialScope:'none',retrievalScope:'none',queries:[],fileIds:[],answer:'按更新后的甲醇约束规划。',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};}});await store.finishChatJob(retry,refreshed);assert.equal(refreshed.budgetUsage.tokens,240);
 const reloadScript=`import {retrieveSharedChatContext} from './apps/api/src/repositories/research-project-memory-repository.mjs';import {closeDatabase} from './apps/api/src/repositories/database.mjs';try{const m=await retrieveSharedChatContext(${JSON.stringify({projectId:p.id,sequence:999999,message:'继续规划'})});console.log(JSON.stringify({binding:m.projectConstraintBinding,contents:m.projectMemory.map(v=>v.content)}));}finally{await closeDatabase();}`;
 const afterRestart=JSON.parse((await promisify(execFile)(process.execPath,['--input-type=module','-e',reloadScript],{cwd:process.cwd(),env:process.env,timeout:30000})).stdout);assert.equal(afterRestart.binding.count,40);assert.ok(afterRestart.contents.includes(changed.content));assert.ok(!afterRestart.contents.includes(manual.content));
 const foreignMemory=await projectMemory.retrieveSharedChatContext({projectId:other.id,sequence:999999,message:'甲醇'});assert.equal(foreignMemory.projectConstraintBinding.count,0);assert.deepEqual(foreignMemory.projectMemory,[]);
});
