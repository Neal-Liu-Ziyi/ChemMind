import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import sharp from "sharp";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';

test(
  "chat project, file scope, durable jobs, cancellation and source preview survive reload",
  { skip: process.env.RUN_CHAT_DATABASE_TESTS !== "1" },
  async (t) => {
    const dbName = `auto_r_chat_test_${Date.now()}`;
    const serverUrl=process.env.TEST_DATABASE_SERVER_URL||"postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres";
    const admin = new pg.Pool({connectionString:serverUrl});
    await admin.query(`CREATE DATABASE ${dbName}`);
    const temp = await mkdtemp(path.join(os.tmpdir(), "auto-r-chat-test-"));
    const testUrl=new URL(serverUrl);testUrl.pathname=`/${dbName}`;process.env.DATABASE_URL=testUrl.href;
    process.env.AUTO_R_UPLOADS_ROOT = temp;
    const db = await import("../apps/api/src/repositories/database.mjs");
    t.after(async () => {
      await db.closeDatabase();
      try{
        assert.notEqual((await admin.query('SELECT current_database() AS name')).rows[0].name,dbName);
        await admin.query(`DROP DATABASE ${dbName}`);
      }finally{await admin.end();await rm(temp, { recursive: true, force: true });}
    });
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,dbName);
    const research =
      await import("../apps/api/src/services/research-service.mjs");
    const repository =
      await import("../apps/api/src/repositories/research-state-repository.mjs");
    await repository.initializeResearchRepository();
    await t.test('persistent login survives a new process and logout remains effective',async()=>{
      const oldUsername=process.env.AUTO_R_LOGIN_USERNAME,oldHash=process.env.AUTO_R_LOGIN_PASSWORD_HASH;
      const username='persistent-login-test',password=crypto.randomBytes(24).toString('hex');
      process.env.AUTO_R_LOGIN_USERNAME=username;
      process.env.AUTO_R_LOGIN_PASSWORD_HASH=crypto.scryptSync(password,'auto-r-local-login-v1',32).toString('hex');
      try {
        await(await import('../apps/api/src/repositories/account-repository.mjs')).initializeAccounts();
        const {createAuthService}=await import('../apps/api/src/services/auth-service.mjs');
        const service=createAuthService();let headers;
        const req={method:'POST',headers:{},socket:{},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({username,password}));}};
        await service.handleAuthRequest(req,{writeHead:(status,next)=>{assert.equal(status,200);headers=next;},end:()=>{}},new URL('http://localhost/api/auth/login'));
        const cookie=headers['Set-Cookie'].split(';')[0];
        const checkInNewProcess=()=>new Promise((resolve,reject)=>{
          const script=`import {getAuthenticatedUser} from './apps/api/src/services/auth-service.mjs';import {closeDatabase} from './apps/api/src/repositories/database.mjs';let input='';for await(const part of process.stdin)input+=part;try{const user=await getAuthenticatedUser({headers:{cookie:JSON.parse(input).cookie},socket:{}});console.log(JSON.stringify(user?{username:user.username}:null));}finally{await closeDatabase();}`;
          const child=spawn(process.execPath,['--input-type=module','-e',script],{stdio:['pipe','pipe','pipe'],env:process.env});
          let output='',error='';const timeout=setTimeout(()=>{child.kill();reject(new Error('Authentication process timed out'));},10000);
          child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>error+=data);
          child.on('error',reject);child.on('close',code=>{clearTimeout(timeout);if(code!==0)reject(new Error(error));else{try{resolve(JSON.parse(output));}catch(cause){reject(cause);}}});
          child.stdin.end(JSON.stringify({cookie}));
        });
        assert.deepEqual(await checkInNewProcess(),{username});
        const rows=(await db.query('SELECT token_hash,username FROM login_sessions')).rows;
        assert.equal(rows.length,1);assert.equal(rows[0].username,username);assert.match(rows[0].token_hash,/^[a-f0-9]{64}$/);assert.ok(!cookie.includes(rows[0].token_hash));
        await service.handleAuthRequest({...req,headers:{cookie}},{writeHead:()=>{},end:()=>{}},new URL('http://localhost/api/auth/logout'));
        assert.equal(await checkInNewProcess(),null);
        assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM login_sessions')).rows[0].count,0);
      }finally{
        if(oldUsername===undefined)delete process.env.AUTO_R_LOGIN_USERNAME;else process.env.AUTO_R_LOGIN_USERNAME=oldUsername;
        if(oldHash===undefined)delete process.env.AUTO_R_LOGIN_PASSWORD_HASH;else process.env.AUTO_R_LOGIN_PASSWORD_HASH=oldHash;
      }
    });
    const store =
      await import("../apps/api/src/repositories/research-chat-repository.mjs");
    const chat =
      await import("../apps/api/src/services/research-chat-service.mjs");
    const files =
      await import("../apps/api/src/services/research-chat-files-service.mjs");
    const p1 = (
      await research.createResearchProject({ name: "Chat integration one" })
    ).project;
    const p2 = (
      await research.createResearchProject({ name: "Chat integration two" })
    ).project;
    const importedProject=(await research.createResearchProject({name:'Imported analysis action fixture'})).project;
    const importedAction=await chat.submitChatMessage(importedProject.id,{message:'Analyze imported literature',requestKey:'imported-action',purpose:'research',sourceMode:'imported',onlineAllowed:true});
    assert.equal(importedAction.sourceMode,'imported');assert.equal(importedAction.onlineAllowed,false);assert.equal(importedAction.budget.accounting,'uncached-input-output-v1');
    const importedLease=await store.claimChatJob();assert.equal(importedLease.sourceMode,'imported');
    await store.finishChatJob(importedLease,{answer:'No input files in this fixture.',kind:'research',citations:[]});
    const {loadChatContextMemory}=await import('../apps/api/src/services/chat-context-memory.mjs');
    const historyFixture=Array.from({length:16},(_,i)=>({id:`context-fixture-${i}`,sequence:i+1,state:'completed',message:i===0?'Only use ethanol.':'Compare catalyst reuse.',result:{answer:'A retained discussion. '.repeat(60)}}));
    const contextJob={projectId:importedProject.id,sessionId:importedAction.sessionId,sequence:100,message:'Continue comparing.'};
    const initialMemory=await loadChatContextMemory(contextJob,historyFixture);
    assert.ok(initialMemory.context.protectedStatements.some(s=>s.content==='Only use ethanol.'));
    const restoredMemory=await loadChatContextMemory({...contextJob,sequence:101},[]);
    assert.ok(restoredMemory.context.protectedStatements.some(s=>s.sourceId==='context-fixture-0:user'));
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM chat_context_summaries WHERE project_id=$1',[importedProject.id])).rows[0].n,1);
    const foreignMemory=await loadChatContextMemory({...contextJob,projectId:p2.id},[]);assert.equal(foreignMemory.entries.length,0);
    const citationService=await import('../apps/api/src/services/chat-citation-service.mjs');
    await assert.rejects(citationService.getChatCitationEvidence(p2.id,importedLease.id,'S13'),/not found/);
    await assert.rejects(citationService.getChatCitationEvidence(importedProject.id,importedLease.id,'S13'),/not found/);
    await t.test('three-tier acquisition persists, deduplicates, imports and rejects stale browser results',async()=>{
      const acquisition=await import('../apps/api/src/services/literature-acquisition-service.mjs');
      const {acquisitionPdf}=await import('./helpers/acquisition-pdf.mjs');
      const paper={title:'Public catalyst comparison study',doi:'10.1234/test-paper',landingUrl:'https://papers.example/article'};
      const first=await acquisition.queueLiteratureAcquisition(p1.id,paper,'access-denied');
      assert.equal(first.state,'browser-queued');
      assert.equal('lease_token' in first,false);
      assert.equal((await acquisition.queueLiteratureAcquisition(p1.id,{...paper,doi:'https://doi.org/10.1234/TEST-PAPER'},'access-denied')).id,first.id);
      await assert.rejects(acquisition.controlLiteratureAcquisition(p2.id,first.id,'manual'));
      await db.query("UPDATE literature_acquisition_tasks SET retry_after=NOW()-INTERVAL '1 second' WHERE id=$1",[first.id]);
      await acquisition.processNextLiteratureAcquisition({acquire:async()=>({reason:'browser-login-or-challenge'})});
      let tasks=(await acquisition.listLiteratureAcquisitions(p1.id)).tasks;
      assert.equal(tasks[0].state,'manual-needed');assert.equal(tasks[0].events.length,4);
      await assert.rejects(acquisition.importLiteratureAcquisition(p1.id,first.id,'wrong.pdf',acquisitionPdf('Other unrelated article','10.7777/different')),{code:'PAPER_IDENTITY_UNCONFIRMED'});
      assert.equal((await acquisition.listLiteratureAcquisitions(p1.id)).tasks[0].reason,'source-mismatch');
      // A researcher's upload wins over a browser request still in flight.
      await acquisition.controlLiteratureAcquisition(p1.id,first.id,'browser');
      let imported;
      await acquisition.processNextLiteratureAcquisition({acquire:async()=>{
        imported=await acquisition.importLiteratureAcquisition(p1.id,first.id,'correct.pdf',acquisitionPdf());
        return {reason:'browser-access-denied'};
      }});
      tasks=(await acquisition.listLiteratureAcquisitions(p1.id)).tasks;
      assert.equal(tasks[0].state,'ready');assert.equal(tasks[0].document_id,imported.id);
      await assert.rejects(acquisition.controlLiteratureAcquisition(p1.id,first.id,'browser'));
      const history=await (await import('../apps/api/src/services/project-research-state.mjs')).loadProjectResearchState(p1.id,999999);
      assert.equal(history.papers[0].documentId,imported.id);
      const cooldown=await acquisition.queueLiteratureAcquisition(p1.id,{...paper,doi:'10.1234/cooldown'},'rate-limited');
      await assert.rejects(acquisition.controlLiteratureAcquisition(p1.id,cooldown.id,'browser'));
      assert.equal(await acquisition.processNextLiteratureAcquisition({acquire:async()=>assert.fail('cooldown must not execute')}),false);
      const interrupted=await acquisition.queueLiteratureAcquisition(p1.id,{...paper,doi:'10.1234/interrupted'},'access-denied');
      await db.query("UPDATE literature_acquisition_tasks SET state='browser-running',lease_token='dead',lease_until=NOW()-INTERVAL '1 minute' WHERE id=$1",[interrupted.id]);
      assert.equal(await acquisition.processNextLiteratureAcquisition({acquire:async()=>({reason:'browser-no-full-text'})}),true);
      assert.equal((await acquisition.listLiteratureAcquisitions(p1.id)).tasks.find(task=>task.id===interrupted.id).state,'manual-needed');
      const attachmentPaper={title:'A new public study of catalytic reaction kinetics',doi:'10.1234/attachment'};
      const attachmentTask=await acquisition.queueLiteratureAcquisition(p1.id,attachmentPaper,'access-denied');
      const uploaded=await files.uploadChatFile(p1.id,'download.pdf','application/pdf',acquisitionPdf(attachmentPaper.title,attachmentPaper.doi));
      assert.equal((await acquisition.listLiteratureAcquisitions(p1.id)).tasks.find(task=>task.id===attachmentTask.id).document_id,uploaded.documentId);
      await store.archiveChatFile(p1.id,uploaded.id);
      const folderPaper={title:'Folder imported catalyst comparison',doi:'10.1234/folder'};
      const folderTask=await acquisition.queueLiteratureAcquisition(p1.id,folderPaper,'access-denied');
      const folderBytes=acquisitionPdf(folderPaper.title,folderPaper.doi);
      const importedFolder=await acquisition.importDownloadedLiterature(p1.id,'new-download.pdf',folderBytes);
      assert.equal(importedFolder.state,'imported');assert.equal(importedFolder.taskId,folderTask.id);
      const structures=await import('../apps/api/src/repositories/literature-structure-repository.mjs');
      const {normalizeDocling}=await import('../apps/api/src/services/literature-structure-policy.mjs');
      const queuedStructure=await structures.queueDocumentStructure(p1.id,importedFolder.documentId);
      await assert.rejects(structures.queueDocumentStructures(p1.id,[]),/between/);
      await assert.rejects(structures.queueDocumentStructures(p2.id,[importedFolder.documentId]),/not available/);
      const bulk=await structures.queueDocumentStructures(p1.id,[importedFolder.documentId,importedFolder.documentId]);assert.equal(bulk.results.length,1);assert.equal(bulk.results[0].id,queuedStructure.id);
      assert.equal((await structures.queueDocumentStructure(p1.id,importedFolder.documentId)).id,queuedStructure.id);
      await assert.rejects(structures.queueDocumentStructure(p2.id,importedFolder.documentId),/not available/);
      let structureJob=await structures.claimDocumentStructure();assert.equal(structureJob.id,queuedStructure.id);
      await structures.updateStructureProgress({...structureJob,lease_token:'stale'},'parsing');
      assert.equal((await structures.listDocumentStructures(p1.id)).find(r=>r.id===structureJob.id).progress_phase,null);
      await structures.updateStructureProgress(structureJob,'extracting-regions',1,2);
      const progressing=(await structures.listDocumentStructures(p1.id)).find(r=>r.id===structureJob.id);assert.equal(progressing.completed_pages,1);assert.equal(progressing.total_pages,2);assert.ok(progressing.original_filename);
      await structures.updateStructureProgress(structureJob,'device-selection',null,null,{selectedDevice:'mps'});
      assert.equal((await structures.listDocumentStructures(p1.id)).find(r=>r.id===structureJob.id).device_runtime.selectedDevice,'mps');
      await structures.updateStructureProgress(structureJob,'cpu-fallback',null,null,{selectedDevice:'cpu',fallbackReason:'gpu-operation-unsupported'});
      const runtime=(await structures.listDocumentStructures(p1.id)).find(r=>r.id===structureJob.id).device_runtime;assert.equal(runtime.selectedDevice,'cpu');assert.equal(runtime.fallbackReason,'gpu-operation-unsupported');
      await structures.updateStructureProgress(structureJob,'extracting-regions',1,2);
      await structures.updateStructureProgress(structureJob,'extracting-regions',3,2);
      assert.equal((await structures.listDocumentStructures(p1.id)).find(r=>r.id===structureJob.id).completed_pages,1);
      const originalEvidence='Original evidence. In this study, esterification with catalyst A gave 95% yield at 80 °C for 2 h.';
      const model=normalizeDocling({pages:{'1':{size:{width:100,height:100}}},texts:[{self_ref:'#/texts/0',label:'text',text:originalEvidence,prov:[{page_no:1,bbox:{l:0,t:90,r:90,b:30,coord_origin:'BOTTOMLEFT'}}]}]}, {documentId:importedFolder.documentId,extractionId:structureJob.id,sourceHash:structureJob.source_sha256});
      assert.equal(await structures.publishDocumentStructure({...structureJob,lease_token:'stale'},model,'fixture','hash'),false);
      await assert.rejects(structures.cancelDocumentStructures(p2.id,[importedFolder.documentId]),/not available/);
      assert.equal(await structures.structureLeaseActive(structureJob),true);
      assert.equal((await structures.cancelDocumentStructures(p1.id,[importedFolder.documentId])).cancelled.length,1);
      assert.equal(await structures.structureLeaseActive(structureJob),false);
      assert.equal(await structures.publishDocumentStructure(structureJob,model,'fixture','hash'),false);
      await structures.failDocumentStructure(structureJob,'late failure');
      assert.equal((await structures.getDocumentStructure(p1.id,importedFolder.documentId,structureJob.id)).state,'cancelled');
      assert.equal((await structures.queueDocumentStructure(p1.id,importedFolder.documentId)).id,structureJob.id);
      const oldJob=structureJob;structureJob=await structures.claimDocumentStructure();
      assert.notEqual(structureJob.lease_token,oldJob.lease_token);
      assert.equal(await structures.publishDocumentStructure(oldJob,model,'fixture','hash'),false);
      assert.equal(await structures.publishDocumentStructure(structureJob,model,'fixture','hash'),true);
      const detail=await structures.getDocumentStructure(p1.id,importedFolder.documentId,structureJob.id);assert.equal(detail.blocks[0].content.text,originalEvidence);
      await assert.rejects(db.query("UPDATE literature_content_blocks SET content='{}' WHERE extraction_id=$1",[structureJob.id]));
      await assert.rejects(db.query("UPDATE literature_extractions SET state='queued' WHERE id=$1",[structureJob.id]));
      assert.equal(detail.blocks[0].locators[0].pageNumber,1);
      await assert.rejects(structures.getDocumentStructure(p2.id,importedFolder.documentId,structureJob.id),/not available/);
      assert.equal((await structures.queueDocumentStructure(p1.id,importedFolder.documentId)).state,'completed');
      assert.equal(await structures.publishDocumentStructure(structureJob,model,'other','hash'),false);
      const chunkStore=await import('../apps/api/src/repositories/literature-chunk-repository.mjs');
      const prepared=await chunkStore.prepareLiteratureChunks(p1.id,importedFolder.documentId,structureJob.id);
      const again=await chunkStore.prepareLiteratureChunks(p1.id,importedFolder.documentId,structureJob.id);assert.equal(again.id,prepared.id);
      const cardStore=await import('../apps/api/src/repositories/literature-card-repository.mjs');
      const cards=await cardStore.getProjectKnowledgeCards(p1.id,[importedFolder.documentId]);assert.equal(cards.cards.length,1);assert.equal(cards.cards[0].setId,prepared.id);
      assert.equal(cards.cards[0].version,'source-card-v3');assert.ok(Array.isArray(cards.cards[0].entityIndex));
      assert.equal(cards.cards[0].excerpts[0].ordinal,0);assert.ok(Array.isArray(cards.cards[0].excerpts[0].segments));
      assert.equal(cards.cards[0].observations.version,'source-observations-v8');assert.ok(Array.isArray(cards.cards[0].observations.records));assert.ok(cards.cards[0].observations.records.every(r=>Array.isArray(r.roleStatements)&&Array.isArray(r.operationMentions)));
      const entry=cards.cards[0].observations.experiments[0];assert.ok(entry);
      const researchLiterature=await import('../apps/api/src/repositories/research-literature-repository.mjs');
      const initialLiterature=await researchLiterature.getResearchLiteratureContext(db,p1.id,'Check experimental yield');assert.equal(initialLiterature.sources.length,1);assert.equal(initialLiterature.sources[0].basis,'literature');assert.equal(initialLiterature.sources[0].measurementCheck,true);
      assert.equal((await researchLiterature.getResearchLiteratureContext(db,p2.id,'Check experimental yield')).sources.length,0);
      assert.equal((await db.query('SELECT reason FROM research_progress_refresh_queue WHERE project_id=$1',[p1.id])).rows[0].reason,'literature-card-changed');
      const reviewStore=await import('../apps/api/src/repositories/literature-experiment-review-repository.mjs');
      const correction={setId:prepared.id,entryId:entry.id,sourceFingerprint:entry.sourceFingerprint,expectedVersion:0,requestId:'correction-request-001',action:'correct',origin:'unclear',fieldRoles:entry.fields.map(f=>({id:f.id,role:f.role})),reason:'Origin requires further review.'};
      assert.equal((await reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,correction)).version,1);
      assert.equal((await db.query('SELECT reason FROM research_progress_refresh_queue WHERE project_id=$1',[p1.id])).rows[0].reason,'literature_experiment_reviews');
      assert.notEqual((await researchLiterature.getResearchLiteratureContext(db,p1.id,'Check experimental yield')).sources[0].id,initialLiterature.sources[0].id);
      assert.equal((await reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,correction)).version,1);
      await assert.rejects(reviewStore.reviewLiteratureExperiment(p2.id,importedFolder.documentId,correction));
      await assert.rejects(reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,{...correction,reason:'Different content with same request'}),/重复请求/);
      const retract={setId:prepared.id,entryId:entry.id,sourceFingerprint:entry.sourceFingerprint,expectedVersion:1,requestId:'retract-request-001',action:'retract',reason:'Withhold this draft.'};
      await reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,retract);
      assert.equal((await cardStore.getProjectKnowledgeCards(p1.id,[importedFolder.documentId])).cards[0].observations.experiments[0].status,'retracted');
      assert.equal((await researchLiterature.getResearchLiteratureContext(db,p1.id,'Check experimental yield')).sources.length,0);
      await assert.rejects(reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,{...retract,requestId:'restore-stale-001',action:'restore'}),/已更新/);
      await reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,{...retract,expectedVersion:2,requestId:'restore-request-001',action:'restore'});
      await assert.rejects(db.query("UPDATE literature_experiment_reviews SET reason='altered' WHERE project_id=$1",[p1.id]),/append-only/);
      const races=await Promise.allSettled([1,2].map(i=>reviewStore.reviewLiteratureExperiment(p1.id,importedFolder.documentId,{...correction,expectedVersion:3,requestId:`concurrent-review-${i}`})));
      assert.equal(races.filter(r=>r.status==='fulfilled').length,1);
      await db.query("UPDATE literature_knowledge_cards SET version='source-card-v1',card=card||'{\"version\":\"source-card-v1\"}'::jsonb WHERE chunk_set_id=$1",[prepared.id]);
      assert.equal((await cardStore.getProjectKnowledgeCards(p1.id,[importedFolder.documentId])).cards[0].version,'source-card-v3');
      const afterRebuild=(await cardStore.getProjectKnowledgeCards(p1.id,[importedFolder.documentId])).cards[0].observations.experiments[0];assert.equal(afterRebuild.reviewVersion,4);assert.equal(afterRebuild.origin,'unclear');assert.equal(afterRebuild.status,'active');assert.equal(afterRebuild.reviewHistory.length,4);
      assert.equal((await researchLiterature.getResearchLiteratureContext(db,p1.id,'Check experimental yield')).sources[0].reviewVersion,4);
      assert.equal((await cardStore.getProjectKnowledgeCards(p2.id,[importedFolder.documentId])).cards.length,0);
      await cardStore.saveCardAssessment(prepared.id,'fixture-query',{status:'confirmed',quote:'Original evidence',chunkId:cards.cards[0].excerpts[0].chunkId});
      assert.equal((await cardStore.readCardAssessments([prepared.id],'fixture-query'))[0].result.quote,'Original evidence');
      const preview=await chunkStore.getLiteratureChunks(p1.id,importedFolder.documentId,structureJob.id);assert.equal(preview.chunks.length,1);
      const retrieved=await chunkStore.retrieveProjectChunks(p1.id,{queries:['Original evidence'],documentIds:[importedFolder.documentId]});assert.equal(retrieved[0].id,preview.chunks[0].id);assert.ok(retrieved[0].rank>0);
      assert.equal((await chunkStore.retrieveProjectChunks(p2.id,{queries:['Original evidence'],documentIds:[importedFolder.documentId]})).length,0);
      assert.equal((await chunkStore.retrieveProjectChunks(p1.id,{queries:['Original evidence'],documentIds:[importedFolder.documentId],excludeIds:[retrieved[0].id]})).length,0);
      const denseStore=await import('../apps/api/src/repositories/chunk-dense-repository.mjs');
      const denseService=await import('../apps/api/src/services/chunk-dense-service.mjs');
      const denseConfig={enabled:true,model:'test-embedding',dimensions:2,batchSize:2};let embeddingCalls=0;
      const denseAdapter={inspectModel:async()=>({digest:'a'.repeat(64)}),embed:async({inputs})=>{embeddingCalls++;return {vectors:inputs.map(()=>[1,0])};}};
      const denseDeps={settings:()=>denseConfig,adapter:denseAdapter,projectId:p1.id};
      await denseService.runChunkIndexTick(denseDeps);
      const vectorState=await denseStore.chunkIndexState(p1.id);assert.equal(vectorState.indexed,1);
      await db.query("UPDATE literature_chunk_index_state SET retry_at=NOW()-INTERVAL '1 second' WHERE project_id=$1",[p1.id]);
      await denseService.runChunkIndexTick(denseDeps);assert.equal(embeddingCalls,1);
      const ranked=await denseService.rankProjectChunks(p1.id,{queryText:'scientific findings',documentIds:[importedFolder.documentId]},denseDeps);assert.equal(ranked.rows[0].id,retrieved[0].id);
      assert.equal((await denseStore.currentProjectChunks(p2.id,{documentIds:[importedFolder.documentId]})).length,0);
      assert.equal((await denseStore.currentProjectChunks(p1.id,{documentIds:[]})).length,0);
      await db.query("UPDATE literature_documents SET lifecycle_status='archived' WHERE id=$1",[importedFolder.documentId]);
      await assert.rejects(denseService.rankProjectChunks(p1.id,{queryText:'findings',documentIds:[importedFolder.documentId]},denseDeps),{code:'CHUNK_DENSE_NOT_READY'});
      await db.query("UPDATE literature_documents SET lifecycle_status='active' WHERE id=$1",[importedFolder.documentId]);
      const link=(await db.query('SELECT * FROM project_literature_links WHERE project_id=$1 AND document_id=$2',[p1.id,importedFolder.documentId])).rows[0];
      await db.query('DELETE FROM project_literature_links WHERE project_id=$1 AND document_id=$2',[p1.id,importedFolder.documentId]);assert.equal((await denseStore.currentProjectChunks(p1.id,{documentIds:[importedFolder.documentId]})).length,0);
      await db.query('INSERT INTO project_literature_links(program_id,project_id,document_id,linked_at,linked_by,is_origin) VALUES($1,$2,$3,$4,$5,$6)',[link.program_id,link.project_id,link.document_id,link.linked_at,link.linked_by,link.is_origin]);
      await db.query("INSERT INTO literature_chunk_sets(id,extraction_id,profile,profile_hash,source_hash,summary) SELECT 'CHS-dense-test-new',extraction_id,'{}','dense-test-new',source_hash,summary FROM literature_chunk_sets WHERE id=$1",[prepared.id]);
      assert.equal((await denseStore.currentProjectChunks(p1.id,{documentIds:[importedFolder.documentId]})).length,0);
      await db.query("DELETE FROM literature_chunk_sets WHERE id='CHS-dense-test-new'");
      assert.equal((await denseService.rankProjectChunks(p1.id,{queryText:'findings',documentIds:[importedFolder.documentId]},denseDeps)).rows.length,1);
      assert.equal((await structures.cancelDocumentStructures(p1.id)).cancelled.length,0);
      assert.equal((await structures.getDocumentStructure(p1.id,importedFolder.documentId,structureJob.id)).state,'completed');
      assert.equal((await chunkStore.getLiteratureChunks(p1.id,importedFolder.documentId,structureJob.id)).chunks[0].id,preview.chunks[0].id);
      const member=preview.chunks[0].members[0],rep=await chunkStore.getChunkSource(p1.id,importedFolder.documentId,structureJob.id,member.representationId);
      assert.equal(rep.text_content.slice(member.startUtf16,member.endUtf16),member.exactText);
      await assert.rejects(chunkStore.prepareLiteratureChunks(p2.id,importedFolder.documentId,structureJob.id),/not available/);
      await assert.rejects(chunkStore.getChunkSource(p2.id,importedFolder.documentId,structureJob.id,member.representationId),/not available/);
      await assert.rejects(db.query("UPDATE literature_text_representations SET text_content='changed' WHERE id=$1",[rep.id]));
      await assert.rejects(db.query("UPDATE literature_chunks SET retrieval_text='changed' WHERE set_id=$1",[prepared.id]));
      const previousStructureFlag=process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE;
      try{
        process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE='true';
        const literature=await import('../apps/api/src/services/literature-service.mjs');
        const autoPdf=acquisitionPdf('Automatic structure queue integration','10.1234/auto-structure');
        const autoDoc=await literature.ingestLiteratureDocument(p1.id,{title:'Automatic structure queue integration',doi:'10.1234/auto-structure',originalFilename:'auto.pdf'},autoPdf);
        const beforeReuse=(await structures.listDocumentStructures(p1.id)).find(row=>row.document_id===autoDoc.id);assert.equal(beforeReuse.state,'queued');
        await literature.ingestLiteratureDocument(p1.id,{title:'Automatic structure queue integration',doi:'10.1234/auto-structure',originalFilename:'auto-again.pdf'},autoPdf);
        assert.equal((await structures.listDocumentStructures(p1.id)).find(row=>row.document_id===autoDoc.id).id,beforeReuse.id);
        const worker=await import('../apps/api/src/services/literature-structure-service.mjs');
        let ready;const started=new Promise(resolve=>{ready=resolve;});
        const processing=worker.processNextDocumentStructure({parse:async(_job,_source,_out,signal)=>new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(signal.reason),{once:true});ready();})});
        await started;
        const stopped=await structures.cancelDocumentStructures(p1.id);worker.abortDocumentParsers(stopped.cancelled.map(row=>row.id));
        await processing;
        assert.equal((await structures.listDocumentStructures(p1.id)).find(row=>row.document_id===autoDoc.id).state,'cancelled');
      }finally{if(previousStructureFlag===undefined)delete process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE;else process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE=previousStructureFlag;}
      const duplicateFolder=await acquisition.importDownloadedLiterature(p1.id,'new-download (1).pdf',folderBytes);
      assert.equal(duplicateFolder.documentId,importedFolder.documentId);assert.equal(duplicateFolder.reused,true);
      const unknownBytes=acquisitionPdf('A separate unknown downloaded study','10.9876/unknown');
      const before=(await db.query('SELECT COUNT(*)::int AS count FROM literature_documents')).rows[0].count;
      assert.equal((await acquisition.importDownloadedLiterature(p1.id,'unknown.pdf',unknownBytes)).state,'needs-match');
      assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM literature_documents')).rows[0].count,before);
      await assert.rejects(acquisition.importDownloadedLiterature(p2.id,'unknown.pdf',unknownBytes,{taskId:folderTask.id}),/not found/);
      await assert.rejects(acquisition.importDownloadedLiterature(p1.id,'broken.pdf',Buffer.from('<html>Login</html>')),/PDF/);
      assert.equal((await acquisition.importDownloadedLiterature(p1.id,'unknown.pdf',unknownBytes,{standalone:true})).state,'imported');
    });
    const png = await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#ff2222" },
    })
      .png()
      .toBuffer();
    const file = await files.uploadChatFile(
      p1.id,
      "../../../scheme.png",
      "image/png",
      png,
    );
    assert.equal(file.filename, "scheme.png");
    assert.ok((await files.readChatFile(p1.id, file.id, true)).contents.length);
    await assert.rejects(files.readChatFile(p2.id, file.id), /not found/);
    const payload = {
      requestKey: "chat-int-1",
      message: "Describe the image",
      attachmentIds: [file.id],
      onlineAllowed: false,
    };
    const queued = await chat.submitChatMessage(p1.id, payload);
    assert.equal((await chat.submitChatMessage(p1.id, payload)).id, queued.id);
    await assert.rejects(
      chat.submitChatMessage(p1.id, { ...payload, message: "Changed request" }),
      /conflicts/,
    );
    await assert.rejects(
      chat.submitChatMessage(p2.id, {
        ...payload,
        requestKey: "bad-cross-project",
      }),
      /attachment/,
    );
    const claimed = await store.claimChatJob();
    assert.equal(claimed.id, queued.id);
    assert.equal(claimed.state, "running");
    await store.updateChatProgress(claimed, "writing", { pages: 1 });
    assert.equal((await chat.getChatState(p1.id)).jobs[0].phase, "writing");
    await store.finishChatJob(
      { ...claimed, leaseToken: "stale" },
      { answer: "Wrong worker" },
    );
    assert.equal((await chat.getChatState(p1.id)).jobs[0].state, "running");
    const {prepareReactionCandidates}=await import('../apps/api/src/services/reaction-candidate-service.mjs');
    const reactionCandidates=await prepareReactionCandidates([{title:'Persisted software fixture',reactants:[{name:'Input',smiles:'CCO'}],product:{name:'Candidate',smiles:'CC=O'},basis:'hypothesis',rationale:'Software test only',evidence:[],uncertainties:[],validationPlan:[],missingInformation:[]}]);
    const reactionCount=(await db.query('SELECT COUNT(*)::int AS n FROM reaction_records WHERE project_id=$1',[p1.id])).rows[0].n;
    await store.finishChatJob(claimed, {
      answer: "Red image",
      researchNotes: "Uploaded a red diagram.",
      citations: [],
      kind: "answer",
      reactionCandidates,
    });
    const persistedCandidate=(await chat.getChatState(p1.id)).jobs.find(j=>j.id===claimed.id).result.reactionCandidates[0];
    assert.equal(persistedCandidate.product.canonicalSmiles,'CC=O');assert.match(persistedCandidate.reactionSvg,/<svg/);assert.equal(persistedCandidate.reactionVerified,false);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM reaction_records WHERE project_id=$1',[p1.id])).rows[0].n,reactionCount);
    assert.equal(
      (await chat.getChatState(p1.id)).researchNotes,
      "Uploaded a red diagram.",
    );
    const next = await chat.submitChatMessage(p1.id, {
      ...payload,
      requestKey: "cancel-test",
    });
    await store.controlChatJob(p1.id, next.id, "cancel");
    assert.equal((await store.listChatJobs(p1.id)).at(-1).state, "cancelled");
    await store.controlChatJob(p1.id, next.id, "retry");
    const second = await store.claimChatJob();
    await store.controlChatJob(p1.id, next.id, "cancel");
    assert.equal(
      await store.heartbeatChatJob(second.id, second.leaseToken),
      false,
    );
    await store.finishChatJob(second, { answer: "Should not publish" });
    assert.equal((await store.listChatJobs(p1.id)).at(-1).result, null);
    const recovery = await chat.submitChatMessage(p1.id, {
      ...payload,
      requestKey: "restart-test",
    });
    const old = await store.claimChatJob();
    await db.query(
      "UPDATE research_chat_jobs SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",
      [recovery.id],
    );
    const renewed = await store.claimChatJob();
    assert.notEqual(renewed.leaseToken, old.leaseToken);
    assert.equal(renewed.id, old.id);
    await store.finishChatJob(renewed, { answer: "Recovered" });
    const newSession = await store.createChatSession(p1.id);
    const separate = await chat.submitChatMessage(p1.id, {
      ...payload,
      requestKey: "separate-session",
      sessionId: newSession.id,
      message: "New conversation only",
    });
    assert.equal(
      (await chat.getChatState(p1.id, newSession.id)).jobs.length,
      1,
    );
    assert.equal(
      (await chat.getChatState(p1.id, queued.sessionId)).jobs.some(
        (j) => j.id === separate.id,
      ),
      false,
    );
    assert.equal(
      (await store.listChatSessions(p2.id)).some((s) => s.id === newSession.id),
      false,
    );
    await assert.rejects(chat.getChatState(p2.id, newSession.id), /not found/);
    await assert.rejects(
      chat.submitChatMessage(p2.id, {
        message: "Wrong project",
        requestKey: "wrong-session",
        sessionId: newSession.id,
      }),
      /not found/,
    );
    await store.archiveChatFile(p1.id, file.id);
    assert.equal((await store.listChatFiles(p1.id)).length, 0);
    assert.ok((await files.readChatFile(p1.id, file.id, true)).contents.length);
    const memory=await import('../apps/api/src/repositories/research-project-memory-repository.mjs');
    const policy=await import('../apps/api/src/repositories/research-memory-policy.mjs');
    await store.finishChatJob(await store.claimChatJob(),{answer:'Separate conversation finished'});
    const publish=async(message,updates,extra={})=>{
      const queued=await chat.submitChatMessage(p1.id,{message,requestKey:crypto.randomUUID(),sessionId:newSession.id});
      const claimed=await store.claimChatJob();assert.equal(claimed.id,queued.id);
      const board=await memory.getProjectMemory(p1.id);
      const validated=policy.validateMemoryUpdates(updates,{sources:[{id:'current-user',kind:'user',text:message}],currentMemories:board.items});
      assert.equal(validated.rejected.length,0);
      await store.finishChatJob(claimed,{answer:'Recorded',projectMemoryUpdates:validated.accepted,...extra});
      return claimed;
    };
    const reuse={summary:'Use matched oxygen controls when studying nickel catalyst deactivation.',applicability:['Nickel catalyst systems with suspected oxidation'],nonApplicability:['Different catalyst systems or missing oxygen controls'],counterexamples:['No validated counterexample available; this is a scoped experience.']};
    const proposal={memoryId:'',expectedVersion:0,category:'constraint',evidenceType:'user-reported',status:'active',content:'Use only nickel catalysts.',reason:'Explicit project constraint',sourceIds:['current-user'],sourceQuotes:['Use only nickel catalysts.'],reuse:{summary:'',applicability:[],nonApplicability:[],counterexamples:[]}};
    const first=await publish('Use only nickel catalysts.',[proposal]);
    let board=await memory.getProjectMemory(p1.id);
    const constraint=board.items[0];assert.equal(constraint.version,1);
    const thirdSession=await store.createChatSession(p1.id);
    const recalled=await memory.retrieveSharedChatContext({...first,sequence:first.sequence+1,sessionId:thirdSession.id,message:'Which nickel catalyst?'},[]);
    assert.equal(recalled.projectMemory[0].content,proposal.content);
    assert.ok(recalled.relatedHistory.some(h=>h.id===first.id));
    assert.equal((await memory.getProjectMemory(p2.id)).items.length,0);
    const foreign=await memory.retrieveSharedChatContext({...first,projectId:p2.id,message:'nickel catalyst'},[]);
    assert.equal(foreign.relatedHistory.length,0);
    const confirmed=await memory.reviseProjectMemory(p1.id,constraint.memoryId,{action:'confirm',expectedVersion:1});
    assert.equal(confirmed.evidenceType,'user-confirmed');
    const corrected=await memory.reviseProjectMemory(p1.id,constraint.memoryId,{action:'edit',expectedVersion:2,content:'Use palladium only for the control.',evidenceType:'user-confirmed'});
    assert.equal(corrected.version,3);
    await assert.rejects(memory.reviseProjectMemory(p1.id,constraint.memoryId,{action:'edit',expectedVersion:1,content:'Stale content'}),/changed/);
    assert.equal((await memory.getMemoryHistory(p1.id,constraint.memoryId)).versions.length,3);
    await assert.rejects(memory.getMemoryHistory(p2.id,constraint.memoryId),/not found/);
    const staleJob=await chat.submitChatMessage(p1.id,{message:'Old statement',requestKey:crypto.randomUUID()});
    const staleLease=await store.claimChatJob();
    await store.finishChatJob(staleLease,{answer:'Stale update ignored',projectMemoryUpdates:[{...proposal,memoryId:constraint.memoryId,expectedVersion:1,sourceRefs:[]}]});
    assert.equal((await store.listChatJobs(p1.id)).find(j=>j.id===staleJob.id).result.memoryWrite.conflicts,1);
    assert.equal((await memory.getMemoryHistory(p1.id,constraint.memoryId)).versions.length,3);
    await publish('SIMULATED SOFTWARE TEST DATA: nickel yield 90%.',[{...proposal,category:'experiment',content:'Nickel yield 90%.',sourceQuotes:['nickel yield 90%.'],reuse}]);
    board=await memory.getProjectMemory(p1.id);
    const simulated=board.items.find(m=>m.evidenceType==='simulated');assert.ok(simulated);assert.equal(board.experiences.length,0);
    await assert.rejects(memory.reviseProjectMemory(p1.id,simulated.memoryId,{action:'confirm',expectedVersion:1}),/reported/);
    await publish('In the matched oxygen control, nickel deactivated.',[{...proposal,category:'failure',content:'Nickel deactivated in the matched oxygen control.',sourceQuotes:['nickel deactivated.'],reuse}]);
    board=await memory.getProjectMemory(p1.id);const failure=board.items.find(m=>m.category==='failure');
    assert.equal(board.experiences.length,0);
    await memory.reviseProjectMemory(p1.id,failure.memoryId,{action:'confirm',expectedVersion:1});
    assert.equal((await memory.getProjectMemory(p2.id)).experiences.length,1);
    const otherProgram=(await research.createResearchProgram({name:'Isolated memory program',description:'Separate program scope test'})).program;
    const p3=(await research.createResearchProject({name:'Outside program',programId:otherProgram.id})).project;
    assert.equal((await memory.getProjectMemory(p3.id)).experiences.length,0);
    const dataFile=await files.uploadChatFile(p1.id,'results.csv','text/csv',Buffer.from('material,outcome\npyridine,failed\n'));
    const recalledFile=await memory.retrieveSharedChatContext({...first,sequence:999999,message:'pyridine'},[]);
    assert.ok(recalledFile.relatedFileIds.includes(dataFile.id));
    assert.equal((await memory.retrieveSharedChatContext({...first,projectId:p2.id,sequence:999999,message:'pyridine'},[])).relatedFileIds.length,0);
    await memory.reviseProjectMemory(p1.id,failure.memoryId,{action:'retract',expectedVersion:2});
    assert.equal((await memory.getProjectMemory(p2.id)).experiences.length,0);
    const cancelled=await chat.submitChatMessage(p1.id,{message:'Do not retain this',requestKey:crypto.randomUUID()});
    const cancelledLease=await store.claimChatJob();
    await store.controlChatJob(p1.id,cancelled.id,'cancel');
    const before=(await memory.getProjectMemory(p1.id)).items.length;
    await store.finishChatJob(cancelledLease,{answer:'Cancelled',projectMemoryUpdates:[proposal]});
    assert.equal((await memory.getProjectMemory(p1.id)).items.length,before);
    const earlier=await chat.submitChatMessage(p1.id,{message:'Earlier queued correction',requestKey:crypto.randomUUID()});
    const earlierLease=await store.claimChatJob();
    const later=await chat.submitChatMessage(p1.id,{message:'Later correction',requestKey:crypto.randomUUID()});
    const laterLease=await store.claimChatJob();
    assert.equal(laterLease.id,later.id);
    await store.finishChatJob(laterLease,{answer:'Latest note',projectMemoryUpdates:[{...proposal,memoryId:constraint.memoryId,expectedVersion:3,content:'Latest nickel boundary',sourceRefs:[{kind:'user',id:later.id,quote:'Later correction'}],reuse:null}]});
    await store.finishChatJob(earlierLease,{answer:'Old answer',projectMemoryUpdates:[{...proposal,memoryId:constraint.memoryId,expectedVersion:4,content:'Earlier boundary',sourceRefs:[],reuse:null}]});
    assert.equal((await memory.getMemoryHistory(p1.id,constraint.memoryId)).versions[0].content,'Latest nickel boundary');
    assert.equal((await store.listChatJobs(p1.id)).find(j=>j.id===earlier.id).result.memoryWrite.conflicts,1);
    const expired=await chat.submitChatMessage(p1.id,{message:'Expired worker',requestKey:crypto.randomUUID()});
    const expiredLease=await store.claimChatJob();
    await db.query("UPDATE research_chat_jobs SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[expired.id]);
    await store.finishChatJob(expiredLease,{answer:'Should not publish',projectMemoryUpdates:[proposal]});
    assert.equal((await store.listChatJobs(p1.id)).find(j=>j.id===expired.id).result,null);
    await db.query(`INSERT INTO research_chat_jobs(id,project_id,request_key,request_hash,message,session_id,state)
      SELECT 'ANCHOR-'||n,$1,'anchor-'||n,'test','Later filler message',$2,'completed' FROM generate_series(1,205) n`,[p1.id,first.sessionId]);
    assert.equal((await store.listChatJobs(p1.id,first.sessionId)).some(j=>j.id===first.id),false);
    assert.equal((await store.listChatJobs(p1.id,first.sessionId,first.id)).some(j=>j.id===first.id),true);
    assert.equal((await store.listChatJobs(p2.id,null,first.id)).some(j=>j.id===first.id),false);
    await store.controlChatJob(p1.id,expired.id,'cancel');
    const intake=await import('../apps/api/src/repositories/project-intake-repository.mjs');
    const briefs=await import('../apps/api/src/repositories/research-brief-repository.mjs');
    const guidedProject=(await research.createResearchProject({name:'Guided project'})).project;
    const initial=await intake.getProjectIntake(guidedProject.id);assert.equal(initial.mode,'offered');assert.deepEqual(initial.fields,{});
    const guided=await intake.changeProjectIntake(guidedProject.id,{action:'guide',expectedVersion:0});
    const firstGuide=await chat.submitChatMessage(guidedProject.id,{message:'Compare ligands',purpose:'intake',requestKey:'intake-first'});
    const guideLease=await store.claimChatJob();assert.equal(guideLease.id,firstGuide.id);
    const u=(field,value,basis='user-stated')=>({field,value,basis,sourceRefs:[{kind:'user',id:firstGuide.id,quote:'Compare ligands'}]});
    await store.finishChatJob(guideLease,{answer:'Which substrates?',citations:[],projectMemoryUpdates:[],briefPatch:{expectedVersion:guided.version,mode:'intake',updates:[u('question','Compare PPh3 and SPhos'),u('objective','Compare isolated yield'),u('researchMode','reaction-optimization','suggested')],questions:['Which substrates?']}});
    const stored=await intake.getProjectIntake(guidedProject.id);assert.equal(stored.mode,'guided');assert.equal(stored.canStart,true);
    assert.equal((await briefs.getResearchBrief(guidedProject.id)).brief.objective,'Compare isolated yield');
    assert.equal((await briefs.getResearchBrief(guidedProject.id)).brief.createdBy,'harness');
    assert.equal((await briefs.getResearchBrief(guidedProject.id)).brief.status,'draft');
    assert.ok((await memory.getProjectMemory(guidedProject.id)).items.some(m=>m.content.includes('Compare isolated yield')));
    const nextSession=await store.createChatSession(guidedProject.id);
    assert.equal((await chat.getChatState(guidedProject.id,nextSession.id)).intake.version,stored.version);
    const edited=await intake.changeProjectIntake(guidedProject.id,{action:'edit',expectedVersion:stored.version,field:'conditions',value:'60 C',basis:'user-stated'});
    assert.equal((await briefs.getResearchBrief(guidedProject.id)).brief.scope.some(s=>s.includes('60 C')),true);
    assert.equal((await intake.getProjectIntakeHistory(guidedProject.id)).versions.length,3);
    await assert.rejects(intake.changeProjectIntake(guidedProject.id,{action:'skip',expectedVersion:0}),/changed/);
    const condition=(await memory.getProjectMemory(guidedProject.id)).items.find(m=>m.sourceRefs.some(s=>s.kind==='project-brief-field'&&s.id==='conditions'));
    await memory.reviseProjectMemory(guidedProject.id,condition.memoryId,{action:'edit',expectedVersion:condition.version,content:'研究条件：70 C',evidenceType:'user-confirmed'});
    const synced=await intake.getProjectIntake(guidedProject.id);assert.equal(synced.fields.conditions.value,'70 C');
    assert.ok((await briefs.getResearchBrief(guidedProject.id)).brief.scope.some(s=>s.includes('70 C')));
    const skipped=await intake.changeProjectIntake(guidedProject.id,{action:'skip',expectedVersion:synced.version});
    assert.equal((await chat.getChatState(guidedProject.id,nextSession.id)).intake.mode,'paused');
    const beforeCancel=await intake.getProjectIntake(guidedProject.id);
    const gCancel=await chat.submitChatMessage(guidedProject.id,{message:'Cancel guide',requestKey:'intake-cancel'});
    const gLease=await store.claimChatJob();await store.controlChatJob(guidedProject.id,gCancel.id,'cancel');
    await store.finishChatJob(gLease,{answer:'Ignored',briefPatch:{expectedVersion:skipped.version,mode:'intake',updates:[u('conditions','90 C')],questions:[]}});
    assert.equal((await intake.getProjectIntake(guidedProject.id)).version,beforeCancel.version);
    assert.equal((await intake.getProjectIntake(p2.id)).fields.conditions,undefined);
    const ready=await intake.getProjectIntake(guidedProject.id);
    const runJob=await chat.submitChatMessage(guidedProject.id,{message:'Start research',purpose:'research',requestKey:'intake-research'});
    const runLease=await store.claimChatJob();assert.equal(runLease.id,runJob.id);assert.equal(runLease.purpose,'research');
    await store.finishChatJob(runLease,{answer:'Research report',citations:[],briefPatch:{expectedVersion:ready.version,mode:'research',updates:[],questions:[]}});
    assert.equal((await intake.getProjectIntake(guidedProject.id)).mode,'started');
    const canonicalBefore=(await briefs.getResearchBrief(guidedProject.id)).brief;
    await db.query("UPDATE research_briefs SET current_version=current_version+1 WHERE project_id=$1",[guidedProject.id]);
    const changed=await intake.changeProjectIntake(guidedProject.id,{action:'edit',expectedVersion:ready.version+1,field:'conditions',value:'75 C',basis:'user-stated'});
    assert.equal(changed.syncNotice,'formal-brief-changed');
    assert.deepEqual((await briefs.getResearchBrief(guidedProject.id)).brief.scope,canonicalBefore.scope);
    const bin=await import('../apps/api/src/repositories/recycle-bin-repository.mjs');
    await assert.rejects(bin.moveToRecycleBin('project',p1.id,{}),/Confirm/);
    await assert.rejects(bin.moveToRecycleBin('project','PRJ-PUBLIC-001',{confirmed:true}),/不能删除/);
    await assert.rejects(bin.moveToRecycleBin('program','PRG-CHEMISTRY-001',{confirmed:true}),/不能删除/);
    const savedMemory=(await memory.getProjectMemory(p1.id)).items.length;
    const tJob=await chat.submitChatMessage(p1.id,{message:'Pending deletion test',requestKey:'trash-running'});
    const tLease=await store.claimChatJob();assert.equal(tLease.id,tJob.id);
    const removed=await bin.moveToRecycleBin('project',p1.id,{confirmed:true});assert.equal(removed.recoverable,true);
    assert.equal((await repository.listProjects()).some(p=>p.id===p1.id),false);
    assert.equal(await store.heartbeatChatJob(tLease.id,tLease.leaseToken),false);
    await store.finishChatJob(tLease,{answer:'Late answer'});
    assert.equal((await store.listChatJobs(p1.id)).find(j=>j.id===tJob.id).state,'cancelled');
    await assert.rejects(repository.restoreProject(p1.id),/回收站/);
    await bin.restoreFromRecycleBin('project',p1.id);
    assert.ok((await repository.listProjects()).some(p=>p.id===p1.id));
    assert.equal((await memory.getProjectMemory(p1.id)).items.length,savedMemory);
    assert.ok((await files.readChatFile(p1.id,file.id,true)).contents.length);
    assert.equal((await store.listChatJobs(p1.id)).find(j=>j.id===tJob.id).state,'cancelled');
    const bp=(await research.createResearchProgram({name:'Recycle bin program',description:'Disposable lifecycle test'})).program;
    const c1=(await research.createResearchProject({name:'Child one',programId:bp.id})).project;
    const c2=(await research.createResearchProject({name:'Child two',programId:bp.id})).project;
    const c3=(await research.createResearchProject({name:'Already removed',programId:bp.id})).project;
    await repository.archiveProject(c2.id);
    await bin.moveToRecycleBin('project',c3.id,{confirmed:true});
    const removedProgram=await bin.moveToRecycleBin('program',bp.id,{confirmed:true});assert.equal(removedProgram.projectCount,2);
    assert.equal((await repository.listPrograms()).some(p=>p.id===bp.id),false);
    assert.equal((await repository.listProjects()).some(p=>p.programId===bp.id),false);
    const trash=await bin.listRecycleBin();assert.equal(trash.programs.find(p=>p.id===bp.id).projectCount,2);
    await assert.rejects(bin.restoreFromRecycleBin('project',c1.id),/先恢复所属/);
    await bin.restoreFromRecycleBin('program',bp.id);
    assert.equal((await repository.listProjects()).find(p=>p.id===c1.id).status,'active');
    assert.equal((await repository.listProjects()).find(p=>p.id===c2.id).status,'archived');
    assert.equal((await repository.listProjects()).some(p=>p.id===c3.id),false);
    assert.ok((await bin.listRecycleBin()).projects.some(p=>p.id===c3.id));
    await bin.restoreFromRecycleBin('project',c3.id);
    const reportService=await import('../apps/api/src/services/chat-literature-report.mjs');
    const reportJob=await chat.submitChatMessage(c1.id,{message:'Report endpoint scope test',requestKey:'report-scope',purpose:'research'});
    const reportLease=await store.claimChatJob();assert.equal(reportLease.id,reportJob.id);
    const entries=[{title:'Unavailable paper',doi:'10.1000/example',url:'https://doi.org/10.1000/example',documentId:null,status:'failed',reasonCode:'provider-unavailable',events:[{round:1,status:'failed',reasonCode:'provider-unavailable'}]}];
    await store.updateChatProgress(reportLease,'reading',{candidates:1,acquired:0,pages:0,literatureAcquisition:entries});
    assert.equal((await reportService.getChatLiteratureReport(c1.id,reportJob.id)).acquisition[0].reasonCode,'provider-unavailable');
    await store.finishChatJob(reportLease,{answer:'No full text acquired',kind:'research',citations:[],statistics:{candidates:1,acquired:0,pages:0},literatureAcquisition:entries});
    const report=await reportService.getChatLiteratureReport(c1.id,reportJob.id);
    assert.equal(report.historyAvailable,true);assert.equal(report.job.id,reportJob.id);
    assert.equal(report.acquisition[0].status,'failed');
    await assert.rejects(reportService.getChatLiteratureReport(c2.id,reportJob.id),/not found in this project/);
    const activityStore=await import('../apps/api/src/repositories/research-activity-repository.mjs');
    const activity=await import('../apps/api/src/services/research-activity-service.mjs');
    const aJob=await chat.submitChatMessage(c1.id,{message:'Activity test',requestKey:'activity-test',purpose:'research'});
    const aLease=await store.claimChatJob();assert.equal(aLease.id,aJob.id);
    await store.updateChatProgress(aLease,'searching',{round:1,candidates:2,acquired:0,pages:0,queries:['public query']});
    await store.updateChatProgress(aLease,'searching',{round:1,candidates:3,acquired:0,pages:0,queries:['public query']});
    await assert.rejects(activityStore.recordChatModelActivity({...aLease,leaseToken:'wrong'},'model-started',{callId:'1:1'}),/lease lost/);
    await activityStore.recordChatModelActivity(aLease,'model-started',{callId:'1:1',schema:'research_chat_plan_v1'});
    await activityStore.recordChatModelActivity(aLease,'model-completed',{callId:'1:1',schema:'research_chat_plan_v1',model:'test-model',durationMs:12,inputTokens:20,outputTokens:10});
    const runningDetail=await activity.researchActivityDetail(c1.id,aJob.id);assert.equal(runningDetail.activity.state,'running');assert.equal(runningDetail.activity.modelCallCount,1);assert.ok(runningDetail.activity.startedAt);assert.equal(runningDetail.events.filter(e=>e.phase==='searching').length,1);
    await store.finishChatJob(aLease,{answer:'Finished',citations:[],kind:'research',statistics:{candidates:3,acquired:0,pages:0},stopReason:'no-further-queries'});
    const completedDetail=await activity.researchActivityDetail(c1.id,aJob.id);assert.ok(completedDetail.activity.endedAt);assert.equal(completedDetail.activity.stopReason,'no-further-queries');assert.equal(completedDetail.modelCalls[0].status,'completed');
    await assert.rejects(activity.researchActivityDetail(c2.id,aJob.id),/not found in this project/);
    const aCancel=await chat.submitChatMessage(c1.id,{message:'Stop activity',requestKey:'activity-stop'});
    const cancelLease=await store.claimChatJob();await store.controlChatJob(c1.id,aCancel.id,'cancel');await store.finishChatJob(cancelLease,null,'Task stopped');
    const cancelledDetail=await activity.researchActivityDetail(c1.id,aCancel.id);assert.equal(cancelledDetail.activity.stopReason,'user-stopped');assert.ok(cancelledDetail.events.some(e=>e.type==='stop-requested'));assert.equal(cancelledDetail.events.at(-1).type,'cancelled');
    await store.controlChatJob(c1.id,aCancel.id,'retry');const retriedLease=await store.claimChatJob();assert.equal(retriedLease.activityAttempt,2);await store.finishChatJob(retriedLease,{answer:'Retry complete',citations:[]});
    assert.ok((await activity.researchActivityDetail(c1.id,aCancel.id)).events.some(e=>e.type==='requeued'));
    const activityList=await activity.researchActivityList(c1.id,{limit:1});assert.equal(activityList.activities.length,1);assert.ok(activityList.nextCursor);
    assert.equal((await activity.researchActivityList(c1.id,{before:activityList.nextCursor,limit:1})).activities.some(j=>j.id===activityList.activities[0].id),false);
    const stageProject=(await research.createResearchProject({name:'Staged brief test'})).project;
    const initialStage=await intake.getProjectIntake(stageProject.id);assert.equal(initialStage.guidance.stageId,'question');
    const skipQuestion=await intake.changeProjectIntake(stageProject.id,{action:'defer-stage',expectedVersion:0,stageId:'question'});
    assert.equal(skipQuestion.fields.question.basis,'unknown');assert.equal(skipQuestion.guidance.stageId,'objects');assert.equal(skipQuestion.canStart,false);
    const stageJob=await chat.submitChatMessage(stageProject.id,{message:'Compare ligands for aryl bromide coupling, isolated yield. Conditions: Pd catalyst. No results yet.',purpose:'intake',requestKey:'stage-bulk'});
    const stageLease=await store.claimChatJob();assert.equal(stageLease.id,stageJob.id);
    await store.finishChatJob(stageLease,{answer:'Next, optional hypotheses and constraints.',citations:[],briefPatch:{expectedVersion:skipQuestion.version,mode:'intake',updates:[u('objective','Compare ligands'),u('objects','Aryl bromide coupling'),u('conditions','Pd catalyst'),u('background','No results yet'),u('successCriteria','Isolated yield')],questions:[]}});
    const stageReady=await intake.getProjectIntake(stageProject.id);assert.equal(stageReady.guidance.stageId,'design');assert.deepEqual(stageReady.guidance.missingFields,['hypotheses','constraints']);
    const receipt=(await store.listChatJobs(stageProject.id)).find(j=>j.id===stageJob.id).result.intakeWrite;
    assert.deepEqual(receipt.changedFields,['objective','objects','conditions','background','successCriteria']);assert.equal(receipt.nextStage,'design');
    const skipDesign=await intake.changeProjectIntake(stageProject.id,{action:'defer-stage',expectedVersion:stageReady.version,stageId:'design'});
    assert.equal(skipDesign.guidance.ready,true);assert.equal(skipDesign.fields.constraints.basis,'unknown');assert.equal(skipDesign.fields.hypotheses.basis,'unknown');assert.equal(skipDesign.fields.successCriteria.value,'Isolated yield');
    const stageSession=await store.createChatSession(stageProject.id);assert.equal((await chat.getChatState(stageProject.id,stageSession.id)).intake.guidance.stageId,'review');
    await assert.rejects(intake.changeProjectIntake(stageProject.id,{action:'defer-stage',expectedVersion:stageReady.version,stageId:'design'}),/changed/);
    const pausedStage=await intake.changeProjectIntake(stageProject.id,{action:'skip',expectedVersion:skipDesign.version});
    assert.equal(pausedStage.mode,'paused');
    const resumed=await chat.submitChatMessage(stageProject.id,{message:'我们继续完善简报',requestKey:'resume-short-brief',sessionId:stageSession.id,onlineAllowed:true});
    const resumeLease=await store.claimChatJob();assert.equal(resumeLease.id,resumed.id);
    const resumedResult=await chat.executeChatWorkflow(resumeLease,{
      generate:async({context})=>{assert.equal(context.responseMode,'guided');return {output:{intent:'research',answer:'继续完善已有简报。',queries:['Suzuki ligand'],fileIds:[],researchNotes:'',briefUpdates:[],projectMemoryUpdates:[],nextBriefQuestions:[]}};},
      searchLocal:async()=>assert.fail('Brief resume must not search literature'),searchDense:async()=>assert.fail('Brief resume must not search dense literature'),capabilityStatus:async()=>assert.fail('Brief resume must not start online discovery'),
    });
    assert.equal(resumedResult.kind,'intake');assert.equal(resumedResult.statistics.candidates,0);
    await store.finishChatJob(resumeLease,resumedResult);
    assert.equal((await chat.getChatState(stageProject.id,stageSession.id)).intake.mode,'guided');
    const budgetJob=await chat.submitChatMessage(stageProject.id,{message:'Budget decision test',requestKey:'budget-test'});
    assert.equal(budgetJob.budget.totalTokens,1000000);
    // Historical jobs retain their original allowance and explicit increase path.
    await db.query('UPDATE research_chat_jobs SET budget=$2 WHERE id=$1',[budgetJob.id,{perCallTokens:48000,totalTokens:85000,modelCalls:8}]);
    const budgetLease=await store.claimChatJob();assert.equal(budgetLease.id,budgetJob.id);
    await store.updateChatProgress(budgetLease,'writing',{candidates:60,acquired:1,pages:15});
    const budgetRequest={id:'budget-request-1',limits:{perCallTokens:48000,totalTokens:85000,modelCalls:8},requiredCallTokens:51000,usedTokens:53200,usedCalls:3,suggested:{perCallTokens:96000,totalTokens:200000,modelCalls:12},canIncrease:true};
    const budgetSnapshot={version:1,observations:{},calls:{},partialResult:{answer:'Saved intermediate report',citations:[],kind:'research',partial:true}};
    assert.equal(await store.pauseChatForBudget({...budgetLease,leaseToken:'wrong'},budgetRequest,budgetSnapshot),false);
    assert.equal(await store.pauseChatForBudget(budgetLease,budgetRequest,budgetSnapshot),true);
    const waiting=(await chat.getChatState(stageProject.id)).jobs.find(j=>j.id===budgetJob.id);
    assert.equal(waiting.state,'awaiting-budget');assert.equal(waiting.progress.pages,15);assert.equal(waiting.result.answer,'Saved intermediate report');assert.equal(waiting.resumeState,undefined);
    assert.equal(await store.claimChatJob(),null);
    await assert.rejects(store.increaseChatBudget(c1.id,budgetJob.id,{requestId:budgetRequest.id,budget:budgetRequest.suggested}),/not found/);
    await assert.rejects(store.increaseChatBudget(stageProject.id,budgetJob.id,{requestId:'stale',budget:budgetRequest.suggested}),/no longer/);
    await assert.rejects(store.increaseChatBudget(stageProject.id,budgetJob.id,{requestId:budgetRequest.id,budget:budgetRequest.limits}),/larger/);
    const approval=await store.increaseChatBudget(stageProject.id,budgetJob.id,{requestId:budgetRequest.id,budget:budgetRequest.suggested});assert.equal(approval.state,'queued');
    await assert.rejects(store.increaseChatBudget(stageProject.id,budgetJob.id,{requestId:budgetRequest.id,budget:budgetRequest.suggested}),/no longer/);
    const approvedLease=await store.claimChatJob();assert.equal(approvedLease.resumeState.partialResult.answer,'Saved intermediate report');assert.equal(approvedLease.budget.perCallTokens,96000);
    await store.pauseChatForBudget(approvedLease,{...budgetRequest,id:'budget-request-2'},budgetSnapshot);
    await store.controlChatJob(stageProject.id,budgetJob.id,'cancel');assert.equal(await store.claimChatJob(),null);
    await assert.rejects(store.increaseChatBudget(stageProject.id,budgetJob.id,{requestId:'budget-request-2',budget:budgetRequest.suggested}),/no longer/);
    assert.ok((await db.query('SELECT resume_state FROM research_chat_jobs WHERE id=$1',[budgetJob.id])).rows[0].resume_state);
    // Recover the old "keep results" cancellation without starting discovery.
    await assert.rejects(store.requestChatResearchFinish(c1.id,budgetJob.id),/not found/);
    const closing=await store.requestChatResearchFinish(stageProject.id,budgetJob.id);
    assert.equal(closing.state,'queued');assert.equal(closing.progress.finishRequested,true);
    assert.equal((await store.requestChatResearchFinish(stageProject.id,budgetJob.id)).id,budgetJob.id);
    const closingLease=await store.claimChatJob();
    const closingResult=await chat.executeChatWorkflow(closingLease,{generate:async()=>assert.fail('Old unknown budget cannot launch a model request')});
    assert.equal(closingResult.stopReason,'researcher-finished');assert.match(closingResult.answer,/Saved intermediate report/);
    await store.finishChatJob(closingLease,closingResult);
    const closed=(await chat.getChatState(stageProject.id)).jobs.find(j=>j.id===budgetJob.id);
    assert.equal(closed.state,'completed');assert.equal(closed.result.statistics.pages,15);assert.equal(closed.result.partial,true);
    // Exercise the actual public/private mapping boundary, including an
    // interrupted finalization, rather than calling the renderer on raw DB rows.
    const recoveryJob=await chat.submitChatMessage(stageProject.id,{message:'Summarize retained papers',requestKey:'private-evidence-recovery',purpose:'research',sourceMode:'imported'});
    const recoveryLease=await store.claimChatJob();
    const quote='The catalyst activity declined after three reuse cycles.';
    const recoveryState={scope:'imported-chunks-v1',papers:[{documentId:'D-recovery',title:'Retained stability study',readSources:[{id:'S9',key:'chunk-recovery',documentId:'D-recovery',title:'Retained stability study',pageNumber:3,pages:[3],text:quote}],analysisState:{documentId:'D-recovery',status:'reviewed',review:{sourceId:'S9',relevance:'analogous',reason:'Related stability result.',quote,pages:[3]}}}],notes:[{sourceId:'S9',reason:'Activity declined on reuse. [S9]',quote}],coverage:[]};
    await store.updateChatProgress(recoveryLease,'reading',{mode:'imported',candidates:1,pages:1,chunks:1,inspectedPapers:1,researchState:recoveryState});
    await store.finishChatJob(recoveryLease,null,'Synthetic timeout');
    await store.requestChatResearchFinish(stageProject.id,recoveryJob.id);
    const firstFinish=await store.claimChatJob();assert.equal(firstFinish.progress.researchState.papers[0].readSources[0].text,quote);
    await store.updateChatProgress(firstFinish,'writing',{...store.mapChatJob((await db.query('SELECT * FROM research_chat_jobs WHERE id=$1',[firstFinish.id])).rows[0]).progress,finalizationStarted:true});
    await store.controlChatJob(stageProject.id,firstFinish.id,'cancel');await store.finishChatJob(firstFinish,null,'Task stopped');
    await store.requestChatResearchFinish(stageProject.id,recoveryJob.id);
    const secondFinish=await store.claimChatJob();
    const recovered=await chat.executeChatWorkflow(secondFinish,{generate:async()=>assert.fail('Local recovery must not call a model')});
    assert.match(recovered.answer,/Activity declined on reuse/);assert.equal(recovered.citations[0].pageNumber,3);assert.equal(recovered.citations[0].id,'S1');
    assert.equal(recovered.analysisNotebook.facts[0].sourceId,'S1');
    await store.finishChatJob(secondFinish,recovered);
    const publicRecovery=(await chat.getChatState(stageProject.id)).jobs.find(j=>j.id===recoveryJob.id);
    assert.equal(publicRecovery.result.researchState,undefined);assert.equal(publicRecovery.progress.researchState,undefined);assert.equal(publicRecovery.result.citations.length,1);
    const pausedFinishJob=await chat.submitChatMessage(stageProject.id,{message:'Finish paused research',requestKey:'finish-paused',purpose:'research'});
    const pausedFinishLease=await store.claimChatJob();
    await store.updateChatProgress(pausedFinishLease,'reading',{candidates:10,pages:0,acquired:0,literatureAcquisition:[{title:'Candidate only',doi:'10.1234/candidate',status:'failed',reasonCode:'access-denied',events:[]}]});
    await store.pauseChatForBudget(pausedFinishLease,{...budgetRequest,id:'finish-pause',usedTokens:85000,usedCalls:8},{version:2,calls:{},observations:{}});
    await assert.rejects(store.requestChatResearchFinish(stageProject.id,pausedFinishJob.id,{requestId:'stale'}),/no longer/);
    await store.requestChatResearchFinish(stageProject.id,pausedFinishJob.id,{requestId:'finish-pause'});
    await assert.rejects(store.increaseChatBudget(stageProject.id,pausedFinishJob.id,{requestId:'finish-pause',budget:budgetRequest.suggested}),/no longer/);
    const finishPaused=await store.claimChatJob();
    const retained=await chat.executeChatWorkflow(finishPaused,{generate:async()=>assert.fail('Exhausted budget cannot call model')});
    assert.match(retained.answer,/Candidate only/);await store.finishChatJob(finishPaused,retained);
    const optimizeJob=await chat.submitChatMessage(stageProject.id,{message:'Analyze existing papers',requestKey:'optimize-existing',purpose:'research',sourceMode:'imported'});
    const optimizeLease=await store.claimChatJob();
    const optimizeSnapshot={version:2,observations:{},calls:{1:{schema:'research_chat_plan_v2',result:{output:{researchDimensions:['measurement'],queries:['yield']},usage:{input_tokens:2000,output_tokens:100}}}}};
    await store.pauseChatForBudget(optimizeLease,{...budgetRequest,id:'optimize-request',usedTokens:2100,usedCalls:1},optimizeSnapshot);
    assert.equal((await chat.getChatState(stageProject.id)).jobs.find(j=>j.id===optimizeJob.id).budgetRequest.canOptimize,true);
    await assert.rejects(store.increaseChatBudget(c1.id,optimizeJob.id,{requestId:'optimize-request',optimize:true}),/not found/);
    const optimized=await store.increaseChatBudget(stageProject.id,optimizeJob.id,{requestId:'optimize-request',optimize:true});
    assert.equal(optimized.budget.totalTokens,optimizeJob.budget.totalTokens);assert.equal(optimized.state,'queued');
    await assert.rejects(store.increaseChatBudget(stageProject.id,optimizeJob.id,{requestId:'optimize-request',optimize:true}),/no longer/);
    const optimizedLease=await store.claimChatJob();assert.equal(optimizedLease.resumeState.calls[1].result.usage.input_tokens,2000);
    const runningSnapshot={...optimizedLease.resumeState,inFlight:{pending:{reservedTokens:1000}}};
    await store.checkpointChatExecution(optimizedLease,runningSnapshot);
    await assert.rejects(store.checkpointChatExecution({...optimizedLease,leaseToken:'stale'},{}),/stopped/);
    await store.finishChatJob(optimizedLease,null,'Fixture interrupted request');
    assert.equal((await db.query('SELECT resume_state FROM research_chat_jobs WHERE id=$1',[optimizedLease.id])).rows[0].resume_state.calls[1].result.usage.input_tokens,2000);
    await store.controlChatJob(stageProject.id,optimizedLease.id,'retry');
    const checkpointRetry=await store.claimChatJob();assert.equal(checkpointRetry.resumeState.inFlight,undefined);assert.equal(checkpointRetry.resumeState.uncertainReservations.pending,1000);
    await store.finishChatJob(checkpointRetry,{answer:'Fixture completed',kind:'research',citations:[]});
    await t.test('one confirmation persists automatic renewals, checkpoints and cancellation',async()=>{
      const auto=await chat.submitChatMessage(stageProject.id,{message:'Automatic continuation fixture',requestKey:'auto-renewal',purpose:'research'});
      const first=await store.claimChatJob();assert.equal(first.id,auto.id);
      const request={id:'auto-limit-1',reason:'CHAT_BUDGET_REQUIRED',kind:'usage',usedTokens:1000000,usedCalls:40,requiredCallTokens:8000,canIncrease:false,limits:auto.budget};
      const snapshot={version:2,calls:{},observations:{retained:{value:'saved observation'}}};
      await store.pauseChatForBudget(first,request,snapshot);
      const pending=(await store.listChatJobs(stageProject.id)).find(j=>j.id===auto.id);
      assert.equal(pending.state,'awaiting-budget');assert.equal(pending.budgetRequest.canContinue,true);
      assert.equal(await store.claimChatJob(),null);
      await assert.rejects(store.increaseChatBudget(c1.id,auto.id,{requestId:request.id,continueAutomatically:true}),/not found/);
      const consent=await store.increaseChatBudget(stageProject.id,auto.id,{requestId:request.id,continueAutomatically:true});
      assert.equal(consent.budget.continueAutomatically,true);assert.equal(consent.budget.totalTokens,2000000);
      await assert.rejects(store.increaseChatBudget(stageProject.id,auto.id,{requestId:request.id,continueAutomatically:true}),/no longer/);
      const next=await store.claimChatJob();assert.deepEqual(next.resumeState,snapshot);
      assert.equal(await store.pauseChatForBudget({...next,leaseToken:'stale'},request,snapshot),false);
      await store.pauseChatForBudget(next,{...request,id:'auto-limit-2',usedTokens:2000000,usedCalls:80},snapshot);
      const renewed=(await store.listChatJobs(stageProject.id)).find(j=>j.id===auto.id);
      assert.equal(renewed.state,'queued');assert.equal(renewed.budgetRequest,null);assert.equal(renewed.budget.totalTokens,3000000);
      const contextLease=await store.claimChatJob();assert.deepEqual(contextLease.resumeState,snapshot);
      const contextRequest={...request,id:'context-limit',reason:'MODEL_CONTEXT_BUDGET_EXCEEDED',kind:'context',requiredCallTokens:200000};
      await store.pauseChatForBudget(contextLease,contextRequest,snapshot);
      assert.equal((await store.listChatJobs(stageProject.id)).find(j=>j.id===auto.id).budgetRequest.canContinue,false);
      await assert.rejects(store.increaseChatBudget(stageProject.id,auto.id,{requestId:contextRequest.id,continueAutomatically:true}),/context or provider fix/);
      await store.controlChatJob(stageProject.id,auto.id,'cancel');assert.equal(await store.claimChatJob(),null);
      const stopped=await chat.submitChatMessage(stageProject.id,{message:'Stop before renewal',requestKey:'auto-renewal-stop'});
      await db.query('UPDATE research_chat_jobs SET budget=$2 WHERE id=$1',[stopped.id,consent.budget]);
      const stoppedLease=await store.claimChatJob();await store.controlChatJob(stageProject.id,stopped.id,'cancel');
      assert.equal(await store.pauseChatForBudget(stoppedLease,request,snapshot),false);
      await store.finishChatJob(stoppedLease,null,'Task stopped');
      assert.equal((await store.listChatJobs(stageProject.id)).find(j=>j.id===stopped.id).state,'cancelled');
    });
    const researchStateService=await import('../apps/api/src/services/project-research-state.mjs');
    const notebookJob=await chat.submitChatMessage(stageProject.id,{message:'Research state checkpoint',requestKey:'research-state-checkpoint',purpose:'research'});
    const notebookLease=await store.claimChatJob();
    const notebook={version:1,scope:'fixture-scope',papers:[{doi:'10.1234/notebook',title:'Previously screened paper',screening:{selected:true,reason:'Direct evidence'},readSections:['abstract'],readSources:[]}],queries:[{scope:'fixture-scope',query:'public example query',status:'completed'}],coverage:[{dimension:'direct evidence',status:'abstract-only',note:'Full text needed'}],notes:[]};
    await store.updateChatProgress(notebookLease,'reviewing',{researchState:notebook,candidates:1,acquired:0,pages:0});
    const savedNotebook=await researchStateService.loadProjectResearchState(stageProject.id,notebookJob.sequence+1);
    assert.equal(savedNotebook.papers[0].screening.reason,'Direct evidence');
    assert.equal((await researchStateService.loadProjectResearchState(c1.id,notebookJob.sequence+1)).papers.some(p=>p.doi==='10.1234/notebook'),false);
    const publicNotebook=(await chat.getChatState(stageProject.id)).jobs.find(j=>j.id===notebookJob.id);
    assert.equal(publicNotebook.progress.researchState,undefined);assert.equal(publicNotebook.progress.researchSummary.coverage[0].status,'abstract-only');
    await store.finishChatJob(notebookLease,{answer:'Notebook test finished',citations:[],kind:'research',researchState:notebook});
    await t.test('automatic quality checks persist per project, deduplicate and enforce lifecycle boundaries',async()=>{
      const quality=await import('../apps/api/src/repositories/paper-quality-repository.mjs');
      const project=(await research.createResearchProject({name:'Automatic quality fixture'})).project;
      const before=await quality.getPaperQuality(project.id);assert.equal(before.editable,true);assert.equal(before.current,null);
      await assert.rejects(quality.runPaperQuality(project.id,'old-hash'),/已更新/);
      const results=await Promise.all([quality.runPaperQuality(project.id,before.inputHash),quality.runPaperQuality(project.id,before.inputHash)]);assert.equal(results[0].id,results[1].id);assert.equal(results[0].report.status,'empty');
      const after=await quality.getPaperQuality(project.id);assert.equal(after.history.length,1);assert.equal(after.current.report.overallRetrievalAccuracy,null);
      assert.equal((await quality.getPaperQuality(p2.id)).current,null);
      await assert.rejects(db.query("UPDATE paper_quality_checks SET report='{}' WHERE project_id=$1",[project.id]));
      await research.archiveResearchProject(project.id,{researcherConfirmed:true});assert.equal((await quality.getPaperQuality(project.id)).editable,false);await assert.rejects(quality.runPaperQuality(project.id,before.inputHash),/active research project/);
    });
    await t.test('research progress preserves versioned drafts, rejects false observation and marks changed context for review',async()=>{
      const progress=await import('../apps/api/src/repositories/research-progress-repository.mjs');
      const {emptyResearchProgress}=await import('../apps/api/src/services/research-progress-policy.mjs');
      const project=(await research.createResearchProject({name:'Research progression fixture'})).project;
      await chat.getChatState(project.id);
      const first=await progress.getResearchProgress(project.id);assert.equal(first.version,0);assert.equal(first.context.formalRecords.experimentResults,0);
      const state={...emptyResearchProgress(),stageQuestion:'Separate conversion and recovery.',status:'awaiting-data',questions:[{id:'Q1',text:'Is the quantitative baseline available?',status:'open',priority:'high',resolution:'',sourceIds:[]}],hypotheses:[{id:'H1',statement:'Conversion may be incomplete.',status:'draft',prediction:'Check reviewed conversion data.',questionIds:['Q1'],sourceIds:[]},{id:'H2',statement:'Recovery may lose product.',status:'draft',prediction:'Check reviewed recovery data.',questionIds:['Q1'],sourceIds:[]}],nextAction:{id:'A1',kind:'measurement-check',status:'awaiting-input',questionIds:['Q1'],rationale:'No project measurements exist.',requiredInputs:'Reviewed measurements and definitions.',decisionRule:'Do not choose an explanation without comparable measurements.',sourceIds:[]}};
      const payload={expectedVersion:0,contextHash:first.context.contextHash,requestId:'progress-fixture-v1',reason:'Initialize planning fixture only',state};
      const saved=await progress.saveResearchProgress(project.id,payload);assert.equal(saved.version,1);assert.equal(saved.state.hypotheses.length,2);
      assert.equal((await progress.saveResearchProgress(project.id,payload)).version,1);
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,reason:'Changed reuse'}),/different content/);
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,requestId:'stale-request'}),/state changed/);
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,expectedVersion:1,requestId:'fake-observed',state:{...state,baseline:{description:'80%',basis:'observed',sourceIds:[]}}}),/observed baseline/);
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,expectedVersion:1,requestId:'foreign-source',state:{...state,baseline:{description:'foreign result',basis:'unknown',sourceIds:['result:outside-project']}}}),/unavailable/);
      assert.equal((await progress.getResearchProgress(project.id)).state.nextAction.id,'A1');
      assert.equal((await progress.getResearchProgress(p2.id)).version,0);
      assert.equal((await progress.getResearchProgressHistory(project.id)).versions.length,1);
      await assert.rejects(db.query("UPDATE research_progress_versions SET state='{}' WHERE project_id=$1",[project.id]));
      await db.query("INSERT INTO research_project_intakes(project_id,version,mode,fields,questions) VALUES($1,1,'paused','{}','[]') ON CONFLICT(project_id) DO UPDATE SET version=research_project_intakes.version+1",[project.id]);
      const changed=await progress.getResearchProgress(project.id);assert.equal(changed.effectiveStatus,'needs-review');
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,expectedVersion:1,requestId:'stale-context'}),/records changed/);
      const revised=await progress.saveResearchProgress(project.id,{...payload,expectedVersion:1,contextHash:changed.context.contextHash,requestId:'reviewed-context',reason:'Reviewed the updated brief'});
      assert.equal(revised.version,2);assert.equal(revised.requiresReview,false);
      // Database events are durable and processed without opening the panel or calling a model.
      for(let i=0;i<100&&await progress.refreshNextResearchProgress();i++);
      const automatic=await progress.getResearchProgress(project.id);
      assert.equal(automatic.version,2);assert.equal(automatic.actor,'researcher');
      assert.deepEqual(automatic.state,revised.state);assert.equal(automatic.automation.proposal.nextAction.kind,'measurement-check');
      await db.query("INSERT INTO research_progress_refresh_queue(project_id,reason) VALUES($1,'duplicate')",[project.id]);
      await progress.refreshNextResearchProgress();assert.equal((await progress.getResearchProgress(project.id)).version,2);
      await db.query("UPDATE research_project_intakes SET version=version+1,fields=$2 WHERE project_id=$1",[project.id,{question:{value:'Updated research question'}}]);
      await Promise.all([progress.refreshNextResearchProgress(),progress.refreshNextResearchProgress()]);
      const refreshed=await progress.getResearchProgress(project.id);assert.equal(refreshed.version,3);
      assert.equal(refreshed.automation.proposal.stageQuestion,state.stageQuestion);assert.equal(refreshed.state.stageQuestion,state.stageQuestion);
      assert.equal(refreshed.requiresReview,true);
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,expectedVersion:2,contextHash:refreshed.context.contextHash,requestId:'autosave-conflict'}),/state changed/);
      const hInput={title:'Competing explanation',statement:'Recovery loss could explain the observation.',status:'active',confidence:0.5,changeReason:'Synthetic planning fixture'};
      await repository.createHypothesis(project.id,hInput);
      await progress.refreshNextResearchProgress();
      const withHypothesis=await progress.getResearchProgress(project.id);
      assert.equal(withHypothesis.automation.proposal.hypotheses[0].statement,state.hypotheses[0].statement);
      assert.equal(withHypothesis.state.hypotheses.length,2);
      // A failed project retries durably without preventing another project from progressing.
      await db.query("UPDATE research_project_intakes SET version=version+1,fields=$2 WHERE project_id=$1",[project.id,{question:{value:{malformed:true}}}]);
      await progress.refreshNextResearchProgress();assert.equal((await progress.getResearchProgress(project.id)).automation.retrying,true);
      const fresh=(await research.createResearchProject({name:'Automatic initial plan'})).project;
      for(let i=0;i<100&&await progress.refreshNextResearchProgress();i++);
      const initialized=await progress.getResearchProgress(fresh.id);assert.equal(initialized.actor,'automation');assert.equal(initialized.automation.overrides.length,0);
      await db.query("UPDATE research_project_intakes SET version=version+1,fields=$2 WHERE project_id=$1",[project.id,{question:{value:'Corrected question'}}]);
      await progress.refreshNextResearchProgress();assert.equal((await progress.getResearchProgress(project.id)).automation.retrying,false);
      const beforeCorrection=await progress.getResearchProgress(project.id);
      const correctedState={...beforeCorrection.state,stageQuestion:'Human corrected target',status:'stopped',decisionNote:'Waiting for equipment repair'};
      const corrected=await progress.saveResearchProgress(project.id,{expectedVersion:beforeCorrection.version,contextHash:beforeCorrection.context.contextHash,requestId:'human-correction-loop',reason:'Manual correction',state:correctedState});
      assert.equal(corrected.automation.proposal.stageQuestion,correctedState.stageQuestion);assert.equal(corrected.automation.proposal.status,'stopped');assert.equal(corrected.automation.proposal.nextAction,null);
      await db.query("INSERT INTO research_progress_refresh_queue(project_id,reason) VALUES($1,'duplicate-after-correction')",[project.id]);
      await progress.refreshNextResearchProgress();assert.equal((await progress.getResearchProgress(project.id)).version,corrected.version);
      assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM experiment_result_records WHERE project_id=$1',[project.id])).rows[0].n,0);
      await research.archiveResearchProject(project.id,{researcherConfirmed:true});
      await assert.rejects(progress.saveResearchProgress(project.id,{...payload,expectedVersion:2,contextHash:revised.context.contextHash,requestId:'archived-write'}),/active research project/);
    });
  },
);
