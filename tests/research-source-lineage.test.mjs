import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {mkdtemp,rm,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {acquisitionPdf} from './helpers/acquisition-pdf.mjs';
import {experimentDesignFixture} from './helpers/experiment-design-fixture.mjs';

test('managed Evidence lineage survives archive, parser changes and original-file loss without treating historical records as current',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_source_lineage_${crypto.randomBytes(8).toString('hex')}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);const url=new URL(server);url.pathname='/'+name;process.env.DATABASE_URL=url.href;
 const temp=await mkdtemp(path.join(os.tmpdir(),'auto-r-source-lineage-'));process.env.AUTO_R_UPLOADS_ROOT=temp;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(temp,{recursive:true,force:true});}});
 const repo=await import('../apps/api/src/repositories/research-state-repository.mjs');await repo.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),files=await import('../apps/api/src/services/research-chat-files-service.mjs'),literature=await import('../apps/api/src/services/literature-service.mjs'),progress=await import('../apps/api/src/repositories/research-progress-repository.mjs'),records=await import('../apps/api/src/repositories/current-record-sources.mjs'),selections=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),designs=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs');
 const p=(await research.createResearchProject({name:'Source lineage fixture'})).project;
 const quote='Native evidence source for dependency checks',upload=await files.uploadChatFile(p.id,'source.pdf','application/pdf',acquisitionPdf(quote+'. This synthetic document describes an external calibration method with retained standards and explicitly unknown applicability to the research project. It is a software fixture, not an experimental finding.'));
 await literature.createProjectLiteratureEvidence(p.id,upload.documentId,{pageNumber:1,quote,title:'Managed source record',summary:'Reported text retained for a software test.',evidenceBasis:'reported',confidence:null,observedAt:'2026-09-01T00:00:00Z',availableToSystemAt:'2026-09-01T00:00:00Z'});
 const evidence=(await repo.loadState(p.id)).evidence.find(e=>e.title==='Managed source record');
 for(const n of [1,2])await repo.createHypothesis(p.id,{title:`Explanation ${n}`,statement:`Testable explanation ${n}.`,status:'active',confidence:null,changeReason:'Synthetic dependency fixture'});
 const hypothesisIds=(await repo.loadState(p.id)).hypotheses.map(h=>h.id);
 await repo.linkHypothesisEvidence(p.id,hypothesisIds[0],{evidenceId:evidence.id,relationship:'supporting',rationale:'Recorded source association; not independently validated.'});
 const drain=async()=>{for(let i=0;i<40;i++)if(!await progress.refreshNextResearchProgress())return;assert.fail('Progress refresh did not settle');};await drain();
 let initial=await progress.getResearchProgress(p.id);
 const initialHash=initial.context.sourceOptions.find(s=>s.recordId===hypothesisIds[0]).evidenceRelationHash;
 const state=structuredClone(initial.state);state.baseline={description:'A reported literature baseline, not a project measurement.',basis:'literature',sourceIds:[`evidence:${evidence.id}`]};
 await progress.saveResearchProgress(p.id,{expectedVersion:initial.version,contextHash:initial.context.contextHash,state,requestId:'lineage-manual-baseline',reason:'Retain the cited baseline'});
 const selection=await selections.getResearchRecordSelection(p.id),chosen=await selections.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:[evidence.id],objective:'Compare the two fixture explanations.',contextHash:selection.contextHash,requestId:'lineage-prepare-plan'});
 let plan=await designs.getWorkspaceExperimentPlan(p.id,chosen.selectionId);plan=await designs.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:'lineage-complete-plan',input:{objective:'Compare the two fixture explanations.',researchMode:'mechanism',hypothesisIds,...experimentDesignFixture(hypothesisIds)}});
 const retained=(await db.query('SELECT to_jsonb(e) AS value FROM evidence_records e WHERE id=$1',[evidence.id])).rows[0].value;
 const check=()=>records.currentRecordSources({query:db.query},p.id,[evidence.id]);assert.equal((await check()).checks[0].verification,'managed-source-current');
 await literature.archiveProjectLiteratureDocument(p.id,upload.documentId);
 const archived=await progress.getResearchProgress(p.id);
 assert.ok(!archived.context.sourceOptions.some(s=>s.id===`evidence:${evidence.id}`));assert.ok(archived.unavailableSourceIds.includes(`evidence:${evidence.id}`));assert.equal(archived.requiresReview,true);
 const changedHypothesis=archived.context.sourceOptions.find(s=>s.recordId===hypothesisIds[0]);assert.notEqual(changedHypothesis.evidenceRelationHash,initialHash);assert.equal(changedHypothesis.unavailableEvidenceRelations,1);assert.equal(changedHypothesis.evidenceRelations[0].sourceAvailable,false);
 assert.equal((await check()).checks[0].verification,'managed-source-unavailable');assert.equal((await designs.getWorkspaceExperimentPlan(p.id,chosen.selectionId)).context.sourcesAvailable,false);
 const staleSelection=await selections.getResearchRecordSelection(p.id);assert.equal(staleSelection.evidence.find(e=>e.id===evidence.id).sourceAvailable,false);
 await assert.rejects(selections.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:[evidence.id],objective:'Do not use a stale source.',contextHash:staleSelection.contextHash,requestId:'lineage-reject-stale-selection'}),/原始来源已失效/);
 await assert.rejects(designs.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:'lineage-reject-stale-approval',reason:'A stale original must not be approved.',researcherConfirmed:true}),/依据已变化/);
 await literature.restoreProjectLiteratureDocument(p.id,upload.documentId);assert.equal((await check()).available,true);
 await assert.rejects(db.query('UPDATE literature_pages SET text_content=$2 WHERE document_id=$1',[upload.documentId,'A corrected page without the original quotation.']),/append-only/);
 assert.equal((await check()).available,true,'The immutable native page was not modified');
 const document=(await db.query('SELECT storage_path FROM literature_documents WHERE id=$1',[upload.documentId])).rows[0],original=path.join(temp,document.storage_path),moved=original+'.temporarily-moved',bytes=await readFile(original);
 await rename(original,moved);try{assert.equal((await check()).checks[0].reason,'source-file-unavailable');}finally{await rename(moved,original);}
 const altered=Buffer.from(bytes);altered[altered.length-2]^=1;await writeFile(original,altered);try{assert.equal((await check()).checks[0].reason,'source-file-changed');}finally{await writeFile(original,bytes);}
 assert.equal((await check()).available,true);
 // Parsing revisions append new structured versions; never disable the native
 // page ledger guard merely to manufacture an obsolete-source fixture.
 const structures=await import('../apps/api/src/repositories/literature-structure-repository.mjs'),chunks=await import('../apps/api/src/repositories/literature-chunk-repository.mjs'),dense=await import('../apps/api/src/repositories/chunk-dense-repository.mjs'),structurePolicy=await import('../apps/api/src/services/literature-structure-policy.mjs');
 await structures.queueDocumentStructure(p.id,upload.documentId);const first=await structures.claimDocumentStructure();
 const publish=async job=>{const text=quote+'. The calibration conditions remain an explicitly synthetic description for testing source binding and not an experimental observation.';const model=structurePolicy.normalizeDocling({pages:{'1':{size:{width:600,height:800}}},texts:[{self_ref:'#/texts/0',label:'text',text,prov:[{page_no:1,bbox:{l:30,t:740,r:550,b:650,coord_origin:'BOTTOMLEFT'}}]}]},{documentId:upload.documentId,extractionId:job.id,sourceHash:job.source_sha256});assert.equal(await structures.publishDocumentStructure(job,model,'fixture','fixture-output'),true);await chunks.prepareLiteratureChunks(p.id,upload.documentId,job.id);};
 await publish(first);const chunk=(await dense.currentProjectChunks(p.id,{documentIds:[upload.documentId]}))[0];assert.ok(chunk);
 const {getProjectKnowledgeCards}=await import('../apps/api/src/repositories/literature-card-repository.mjs'),{CHEMICAL_ENTITY_VERSION}=await import('../apps/api/src/services/chemical-entity-policy.mjs');
 const cached=(await getProjectKnowledgeCards(p.id)).cards[0];assert.ok(cached);
 await db.query('UPDATE literature_knowledge_cards SET card=$1 WHERE chunk_set_id=$2',[{...cached,entityVersion:'chemical-entities-v1',staleEntitySentinel:true},cached.setId]);
 const rebuilt=(await getProjectKnowledgeCards(p.id)).cards.find(c=>c.setId===cached.setId);assert.equal(rebuilt.entityVersion,CHEMICAL_ENTITY_VERSION);assert.equal(rebuilt.staleEntitySentinel,undefined);assert.deepEqual(rebuilt.excerpts,cached.excerpts);
 const source={sourceId:'S1',documentId:upload.documentId,setId:chunk.chunk_set_id,chunkId:chunk.id,quote,pages:[1],title:'Versioned excerpt'};
 const versioned=(await repo.appendEvidence(p.id,{type:'literature',title:'Versioned excerpt record',summary:quote,sourceType:'literature',sourceTitle:'Versioned excerpt',sourceLocator:'test:versioned-excerpt',evidenceBasis:'reported',provenance:{source},confidence:null,observedAt:'2026-09-01T00:00:00Z',availableToSystemAt:'2026-09-01T00:00:00Z'})).evidence.find(e=>e.title==='Versioned excerpt record');
 assert.equal((await records.currentRecordSources({query:db.query},p.id,[versioned.id])).available,true);
 await drain();
 await db.query("INSERT INTO literature_extractions(id,document_id,requested_project_id,source_sha256,profile,profile_hash,state) SELECT $2,document_id,requested_project_id,source_sha256,profile||'{\"fixtureRevision\":2}'::jsonb,profile_hash||'-revision-2','queued' FROM literature_extractions WHERE id=$1",[first.id,`EXT-${crypto.randomUUID()}`]);
 await publish(await structures.claimDocumentStructure());
 assert.equal((await progress.getResearchProgress(p.id)).automation.pending,true,'A new chunk version queues dependent planning updates');
 assert.equal((await records.currentRecordSources({query:db.query},p.id,[versioned.id])).available,false,'An old chunk binding cannot silently move to a new extraction even when the quote survives');
 assert.deepEqual((await db.query('SELECT to_jsonb(e) AS value FROM evidence_records e WHERE id=$1',[evidence.id])).rows[0].value,retained,'Do not rewrite or delete the historical Evidence record');
 assert.equal((await db.query('SELECT count(*)::int AS n FROM experiment_result_records WHERE project_id=$1',[p.id])).rows[0].n,0);
});
