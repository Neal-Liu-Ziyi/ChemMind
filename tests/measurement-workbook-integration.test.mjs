import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {Readable} from 'node:stream';
import {parseMeasurementCsv} from '../apps/api/src/services/measurement-csv.mjs';
import {experimentDesignFixture} from './helpers/experiment-design-fixture.mjs';
import {previewMeasurementFile} from '../apps/api/src/services/measurement-file-preview.mjs';
import {documentParserSettings} from '../apps/api/src/services/document-parser-settings.mjs';

test('managed XLSX originals prefill approved experiments without publishing results until explicit review',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_xlsx_${Date.now()}`,admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres'});
 await admin.query(`CREATE DATABASE ${name}`);const url=new URL(process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres');url.pathname=`/${name}`;process.env.DATABASE_URL=url.href;
 const temp=await mkdtemp(path.join(os.tmpdir(),'auto-r-xlsx-integration-'));process.env.AUTO_R_UPLOADS_ROOT=temp;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{assert.notEqual((await admin.query('SELECT current_database() AS name')).rows[0].name,name);await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(temp,{recursive:true,force:true});}});
 assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,name,'Do not initialize fixtures outside the newly created database');
 const repository=await import('../apps/api/src/repositories/research-state-repository.mjs');await repository.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),selection=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),designs=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs'),raw=await import('../apps/api/src/services/experiment-raw-files.mjs'),measurements=await import('../apps/api/src/repositories/measurement-result-repository.mjs');
 const p=(await research.createResearchProject({name:'Isolated XLSX software fixture'})).project,other=(await research.createResearchProject({name:'Other XLSX fixture'})).project;
 for(const i of [1,2])await research.addProjectHypothesis(p.id,{title:`Fixture ${i}`,statement:`Testable software fixture explanation ${i}.`,status:'active',confidence:null,changeReason:'Software lifecycle fixture only.'});
 await research.addProjectEvidence(p.id,{type:'observation',title:'Synthetic baseline',summary:'Isolated software fixture, not a real research measurement.',sourceType:'instrument',sourceTitle:'Fixture notebook',sourceLocator:'Fixture A',evidenceBasis:'observed',confidence:null,observedAt:'2026-08-01T00:00:00Z',availableToSystemAt:'2026-08-01T00:00:00Z',provenance:{researcherConfirmed:true}});
 const current=await selection.getResearchRecordSelection(p.id),hypothesisIds=current.hypotheses.map(h=>h.id),chosen=await selection.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:current.evidence.map(e=>e.id),objective:'Compare the synthetic fixture observations.',contextHash:current.contextHash,requestId:'xlsx-plan-fixture'});
 let plan=await designs.getWorkspaceExperimentPlan(p.id,chosen.selectionId);const design=experimentDesignFixture(hypothesisIds);design.metrics=[{...design.metrics[0],name:'Conversion',basis:'conversion',unit:'%'}];
 plan=await designs.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:'xlsx-draft-fixture',input:{objective:'Compare the synthetic fixture observations.',researchMode:'mechanism',hypothesisIds,...design}});
 await designs.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:'xlsx-approve-fixture',researcherConfirmed:true,reason:'Approve isolated software fixture groups.'});
 const before=await repository.loadState(p.id),experiments=before.experiments,first=experiments[0],cells=Object.fromEntries([2,4,5].map((row,i)=>[`A${row}`,{value:experiments[i].id}]));
 const {handleApiRequest}=await import('../apps/api/src/routes/research-routes.mjs');
 const route=async(method,pathname,payload)=>{const bytes=payload?Buffer.from(JSON.stringify(payload)):Buffer.alloc(0),req=Object.assign(Readable.from(bytes.length?[bytes]:[]),{method,headers:{'content-length':String(bytes.length)}}),result={};const res={writeHead:(status,headers)=>{result.status=status;result.headers=headers;},end:body=>{result.body=String(body||'');}};await handleApiRequest(req,res,new URL(pathname,'http://fixture.local'));return result;};
 const template=await route('GET',`/api/projects/${p.id}/measurement-result-batches/template`);assert.equal(template.status,200);const templateRows=parseMeasurementCsv(template.body);assert.deepEqual(templateRows.map(r=>r.experiment_id).sort(),experiments.map(e=>e.id).sort());assert.ok(templateRows.every(r=>r.value===''));
 const bytes=execFileSync(documentParserSettings().python,['-I','-B',fileURLToPath(new URL('./helpers/measurement-workbook-variant.py',import.meta.url))],{input:JSON.stringify({path:fileURLToPath(new URL('./fixtures/measurement-workbook.xlsx',import.meta.url)),sheets:{'xl/worksheets/sheet1.xml':{cells},'xl/worksheets/sheet3.xml':{cells:{A2:{value:first.id}}},'xl/worksheets/sheet4.xml':{cells:{A2:{value:first.id}}}}}),maxBuffer:2*1024*1024});
 const uploaded=await raw.uploadExperimentRawFile(p.id,'fixture-results.xlsx',bytes),file=await raw.readExperimentRawFile(p.id,uploaded.id);
 const drafts=await import('../apps/api/src/repositories/measurement-draft-repository.mjs'),draftKey=`result-${first.id}`;
 const incomplete={input:{sampleId:'',origin:'simulation',recordingMode:'prospective',observedAt:'',summary:'',conditionsMode:'unknown',actualConditions:'',deviationReason:'',metrics:[],files:[{fileId:uploaded.id,sha256:uploaded.sha256,locator:'Excel sheet1'}],impacts:[]},reason:'Unfinished fixture input',baseResultVersion:0,baseContextHash:'fixture-base',researcherConfirmed:true,reconcileHypotheses:true};
 const draftStateBefore=await repository.loadState(p.id);let draft=await drafts.getMeasurementDraft(p.id,draftKey);assert.equal(draft.version,0);
 const draftRequest={expectedVersion:0,requestId:'save-measurement-draft',data:incomplete};draft=await drafts.saveMeasurementDraft(p.id,draftKey,draftRequest);assert.equal(draft.version,1);assert.equal(draft.data.researcherConfirmed,undefined);assert.equal(draft.data.reconcileHypotheses,undefined);assert.equal(draft.data.input.origin,'simulation');
 assert.equal((await drafts.saveMeasurementDraft(p.id,draftKey,draftRequest)).version,1);
 const persistedDraft=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',"import fs from 'node:fs';import {getMeasurementDraft} from './apps/api/src/repositories/measurement-draft-repository.mjs';import {closeDatabase} from './apps/api/src/repositories/database.mjs';const input=JSON.parse(fs.readFileSync(0,'utf8'));try{console.log(JSON.stringify(await getMeasurementDraft(input.projectId,input.key)));}finally{await closeDatabase();}"],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{PATH:process.env.PATH,DATABASE_URL:url.href},input:JSON.stringify({projectId:p.id,key:draftKey}),encoding:'utf8'}));assert.deepEqual(persistedDraft.data,draft.data);
 await assert.rejects(drafts.getMeasurementDraft(other.id,draftKey),/当前项目/);
 await assert.rejects(drafts.saveMeasurementDraft(other.id,'batch',{expectedVersion:0,requestId:'foreign-draft-file',data:{rows:[],selected:[],fileId:uploaded.id,sheet:'',defaultReason:''}}),/当前项目/);
 const race=await Promise.allSettled(['first','second'].map(reason=>drafts.saveMeasurementDraft(p.id,draftKey,{expectedVersion:1,requestId:`draft-race-${reason}`,data:{...incomplete,reason}})));assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.equal(race.find(r=>r.status==='rejected').reason.code,'MEASUREMENT_DRAFT_CONFLICT');
 const cleared=await drafts.saveMeasurementDraft(p.id,draftKey,{expectedVersion:2,requestId:'clear-input-draft',data:null});assert.equal(cleared.version,3);assert.equal(cleared.data,null);await assert.rejects(drafts.saveMeasurementDraft(p.id,draftKey,{...draftRequest,requestId:'late-draft-resurrection'}),{code:'MEASUREMENT_DRAFT_CONFLICT'});
 const batchDraft=await drafts.saveMeasurementDraft(p.id,'batch',{expectedVersion:0,requestId:'batch-input-draft',data:{rows:[{experimentId:first.id,...incomplete,reviewed:{researcherConfirmed:true}}],selected:[first.id],fileId:uploaded.id,sheet:'Measurements',defaultReason:'Fixture'}});assert.equal(batchDraft.data.rows[0].reviewed,undefined);
 const draftStateAfter=await repository.loadState(p.id);for(const key of ['evidence','hypotheses','experiments','experimentResults'])assert.deepEqual(draftStateAfter[key],draftStateBefore[key]);
 const routedDraft=await route('GET',`/api/projects/${p.id}/measurement-drafts/batch`);assert.equal(routedDraft.status,200);assert.equal(JSON.parse(routedDraft.body).data.rows[0].input.sampleId,'');
 const clearedRoute=await route('POST',`/api/projects/${p.id}/measurement-drafts/batch`,{expectedVersion:batchDraft.version,requestId:'clear-batch-through-route',data:null});assert.equal(clearedRoute.status,200);assert.equal(JSON.parse(clearedRoute.body).data,null);
 await research.archiveResearchProject(other.id);assert.equal((await drafts.getMeasurementDraft(other.id,'batch')).editable,false);await assert.rejects(drafts.saveMeasurementDraft(other.id,'batch',{expectedVersion:0,requestId:'archived-draft-attempt',data:null}),/不可编辑/);await research.restoreResearchProject(other.id);
 assert.equal((await raw.uploadExperimentRawFile(p.id,'fixture-results.xlsx',bytes)).id,uploaded.id);await assert.rejects(raw.readExperimentRawFile(other.id,uploaded.id),/当前项目/);
 assert.equal((await previewMeasurementFile(file,experiments)).requiresSheetSelection,true);
 const preview=await previewMeasurementFile(file,experiments,{sheet:'Measurements'});assert.equal(preview.drafts.length,3);assert.deepEqual(preview.errors,[]);
 const formulas=await previewMeasurementFile(file,experiments,{sheet:'Formulas'});assert.equal(formulas.drafts.length,0);assert.match(formulas.errors.join(' '),/公式/);
 const unchanged=await repository.loadState(p.id);for(const key of ['evidence','hypotheses','experiments','experimentResults'])assert.deepEqual(unchanged[key],before[key]);
 let context=await measurements.getMeasurementResult(p.id,first.id);const input={...preview.drafts.find(d=>d.experimentId===first.id).input,summary:'Synthetic XLSX result for software testing.'};
 const payload={expectedVersion:0,contextHash:context.contextHash,requestId:'xlsx-record-fixture',researcherConfirmed:true,reason:'Explicit review in isolated fixture database.',input};
 await assert.rejects(measurements.saveMeasurementResult(p.id,first.id,{...payload,researcherConfirmed:false}),/确认/);
 for(const origin of ['simulation','literature'])await assert.rejects(measurements.saveMeasurementResult(p.id,first.id,{...payload,input:{...input,origin}}),/项目实测/);
 const dates=await previewMeasurementFile(file,experiments,{sheet:'Dates'});await assert.rejects(measurements.saveMeasurementResult(p.id,first.id,{...payload,input:{...dates.drafts[0].input,summary:input.summary}}),/时区/);
 assert.equal((await measurements.getMeasurementResult(p.id,first.id)).version,0);
 context=await measurements.saveMeasurementResult(p.id,first.id,payload);assert.equal(context.version,1);assert.equal(context.revisions[0].input.metrics[0].value,29);assert.equal(context.revisions[0].input.files[0].sha256,uploaded.sha256);assert.match(context.revisions[0].input.files[0].locator,/Excel 'Measurements'.*rows 2/);
 assert.equal((await repository.loadState(p.id)).experimentResults.length,1);
 assert.deepEqual((await raw.readExperimentRawFile(p.id,uploaded.id)).contents,bytes);
 const replay=await previewMeasurementFile(await raw.readExperimentRawFile(p.id,uploaded.id),(await repository.loadState(p.id)).experiments,{sheet:'Measurements'});assert.equal(replay.drafts.length,3);assert.equal((await measurements.getMeasurementResult(p.id,first.id)).version,1,'Re-preview does not append or overwrite a result');
 const batchEntries=await Promise.all(replay.drafts.map(async draft=>{const c=await measurements.getMeasurementResult(p.id,draft.experimentId);return {experimentId:draft.experimentId,expectedVersion:c.version,contextHash:c.contextHash,researcherConfirmed:true,reconcileHypotheses:false,reason:'Reviewed batch fixture.',input:{...draft.input,summary:input.summary}};}));
 const batch={requestId:'reviewed-batch-fixture',researcherConfirmed:true,entries:batchEntries},beforeBatch=await repository.loadState(p.id);
 for(const altered of [
  {...batch,entries:[...batchEntries,batchEntries[0]]},
  {...batch,entries:batchEntries.map((e,i)=>i===2?{...e,researcherConfirmed:false}:e)},
  {...batch,entries:batchEntries.map((e,i)=>i===2?{...e,expectedVersion:99}:e)},
  {...batch,entries:batchEntries.map((e,i)=>i===2?{...e,input:{...e.input,origin:'simulation'}}:e)}
 ]){
  await assert.rejects(measurements.saveMeasurementBatch(p.id,altered));
  const after=await repository.loadState(p.id);for(const key of ['evidence','hypotheses','experiments','experimentResults'])assert.deepEqual(after[key],beforeBatch[key]);
 }
 await assert.rejects(measurements.saveMeasurementBatch(other.id,batch),/当前项目/);
 // Force a failure after one new entry has been written inside the transaction.
 await db.query("CREATE FUNCTION reject_batch_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reason='force-late-fixture-failure' THEN RAISE EXCEPTION 'late fixture failure'; END IF; RETURN NEW; END $$");
 await db.query('CREATE TRIGGER reject_batch_fixture BEFORE INSERT ON experiment_result_revisions FOR EACH ROW EXECUTE FUNCTION reject_batch_fixture()');
 try{await assert.rejects(measurements.saveMeasurementBatch(p.id,{...batch,entries:batchEntries.map((e,i)=>i===2?{...e,reason:'force-late-fixture-failure'}:e)}),/late fixture failure/);}finally{await db.query('DROP TRIGGER reject_batch_fixture ON experiment_result_revisions');await db.query('DROP FUNCTION reject_batch_fixture()');}
 const rolledBack=await repository.loadState(p.id);for(const key of ['evidence','hypotheses','experiments','experimentResults'])assert.deepEqual(rolledBack[key],beforeBatch[key]);assert.equal((await db.query('SELECT count(*)::int AS n FROM measurement_batch_receipts')).rows[0].n,0);
 const [receipt,concurrent]=await Promise.all([measurements.saveMeasurementBatch(p.id,batch),measurements.saveMeasurementBatch(p.id,batch)]);assert.equal(receipt.id,concurrent.id);assert.equal(receipt.records.length,3);assert.equal(receipt.records.filter(r=>r.status==='unchanged').length,1);assert.equal((await repository.loadState(p.id)).experimentResults.length,3);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM experiment_result_revisions WHERE project_id=$1',[p.id])).rows[0].n,3);
 const restart=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',"import fs from 'node:fs';import {saveMeasurementBatch} from './apps/api/src/repositories/measurement-result-repository.mjs';import {closeDatabase} from './apps/api/src/repositories/database.mjs';const {projectId,payload}=JSON.parse(fs.readFileSync(0,'utf8'));try{console.log(JSON.stringify(await saveMeasurementBatch(projectId,payload)));}finally{await closeDatabase();}"],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{PATH:process.env.PATH,DATABASE_URL:url.href,AUTO_R_UPLOADS_ROOT:temp},input:JSON.stringify({projectId:p.id,payload:batch}),encoding:'utf8'}));assert.equal(restart.id,receipt.id);assert.deepEqual(restart.records,receipt.records);
 await assert.rejects(measurements.saveMeasurementBatch(p.id,{...batch,entries:batchEntries.slice(1)}),/重试不能修改/);
 // A later correction makes an older multi-entry review stale. No other entry
 // may be appended when that stale submission is rejected.
 const correctionEntries=await Promise.all(batchEntries.map(async e=>{const c=await measurements.getMeasurementResult(p.id,e.experimentId);return {...e,expectedVersion:c.version,contextHash:c.contextHash,input:{...e.input,summary:'Corrected software fixture summary.'}};}));
 const last=correctionEntries[2];await measurements.saveMeasurementResult(p.id,last.experimentId,{...last,requestId:'individual-before-batch'});
 const beforeStale=await repository.loadState(p.id);await assert.rejects(measurements.saveMeasurementBatch(p.id,{...batch,requestId:'stale-reviewed-batch',entries:correctionEntries}),/更新/);
 const afterStale=await repository.loadState(p.id);for(const key of ['evidence','hypotheses','experiments','experimentResults'])assert.deepEqual(afterStale[key],beforeStale[key]);
 const freshEntries=await Promise.all(correctionEntries.map(async e=>{const c=await measurements.getMeasurementResult(p.id,e.experimentId);return {...e,expectedVersion:c.version,contextHash:c.contextHash};}));
 const corrected=await measurements.saveMeasurementBatch(p.id,{...batch,requestId:'fresh-reviewed-batch',entries:freshEntries});assert.deepEqual(corrected.records.map(r=>r.version),[2,2,2]);
 const history=await measurements.getMeasurementResult(p.id,first.id);assert.equal(history.revisions.length,2);assert.equal(history.revisions[1].input.summary,input.summary);assert.equal(history.revisions[0].input.files[0].sha256,uploaded.sha256);
 const routed=await route('POST',`/api/projects/${p.id}/measurement-result-batches`,{...batch,requestId:'fresh-reviewed-batch',entries:freshEntries});assert.equal(routed.status,200);assert.equal(JSON.parse(routed.body).id,corrected.id);
});
