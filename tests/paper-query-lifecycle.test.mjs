import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {acquisitionPdf} from './helpers/acquisition-pdf.mjs';
test('paper query cancellation and failed-worker retry preserve completed reviews across fresh processes',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_paper_lifecycle_${Date.now()}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);
 const url=new URL(server);url.pathname=`/${name}`;process.env.DATABASE_URL=url.href;
 const uploads=await mkdtemp(path.join(os.tmpdir(),'auto-r-paper-lifecycle-'));process.env.AUTO_R_UPLOADS_ROOT=uploads;
 const db=await import('../apps/api/src/repositories/database.mjs');
 t.after(async()=>{t.diagnostic('Closing lifecycle fixture connections');await db.closeDatabase();try{const current=(await admin.query('SELECT current_database() AS name')).rows[0].name;assert.notEqual(current,name,'Cleanup connection must not use the fixture database');await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(uploads,{recursive:true,force:true});}});
 const repository=await import('../apps/api/src/repositories/research-state-repository.mjs');await repository.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),chat=await import('../apps/api/src/services/research-chat-service.mjs'),store=await import('../apps/api/src/repositories/research-chat-repository.mjs');
 const project=(await research.createResearchProject({name:'Paper lifecycle test'})).project;
 const files=await import('../apps/api/src/services/research-chat-files-service.mjs');
 for(let i=0;i<6;i++)await files.uploadChatFile(project.id,`study-${i}.pdf`,'application/pdf',acquisitionPdf(`Catalyst deactivation study ${i}`,`10.1234/lifecycle-${i}`));
 const worker=mode=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['tests/fixtures/paper-query-worker.mjs'],{env:{...process.env,AUTO_R_PAPER_LIFECYCLE_WORKER:'1'},stdio:['pipe','pipe','pipe']});let output='',errors='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>errors+=v);child.on('error',reject);child.on('exit',code=>{if(code)reject(new Error(errors));else{try{resolve(JSON.parse(output.trim()));}catch(error){reject(error);}}});child.stdin.end(JSON.stringify({mode}));});
 for(const mode of ['fail','cancel']){
  const submitted=await chat.submitChatMessage(project.id,{message:'哪些论文讨论催化剂失活？',purpose:'research',requestKey:`restart-${mode}`,sourceMode:'imported',onlineAllowed:false});
  const first=await worker(mode);assert.equal(first.id,submitted.id);assert.equal(first.state,mode==='fail'?'failed':'cancelled');
  const stored=(await db.query('SELECT state,resume_state FROM research_chat_jobs WHERE id=$1',[submitted.id])).rows[0];assert.equal(Object.keys(stored.resume_state.calls).length,2);
  await store.controlChatJob(project.id,submitted.id,'retry');
  const resumed=await worker('resume');assert.equal(resumed.state,'completed',JSON.stringify(resumed));assert.deepEqual(resumed.calls,['paper_card_matches_v1']);assert.equal(resumed.citations,6);assert.equal(resumed.inspected,6);
  t.diagnostic(`${mode}: fresh worker resumed successfully`);
  const final=(await store.listChatJobs(project.id)).find(j=>j.id===submitted.id);assert.equal(final.result.statistics.inspectedPapers,6);assert.equal(final.result.searchExecution.onlineAttempts,0);
 }
});
