import crypto from 'node:crypto';
import {query,withTransaction} from '../repositories/database.mjs';
import {assertChatProject} from '../repositories/research-chat-repository.mjs';
import {ingestLiteratureDocument,getProjectLiterature} from './literature-service.mjs';
import {acquisitionKey,acquisitionLinks,validateAcquiredPdf,acquisitionCsv,normalizePaperDoi,acquiredPdfIdentity,identityMatches} from './literature-acquisition-policy.mjs';
import {acquireWithBrowser} from '../adapters/browser-literature-acquisition.mjs';

const event=(state,reason,url)=>({state,reason,...(url?{url}:{}),at:new Date().toISOString()});
const view=({lease_token,lease_until,...row})=>({...row,links:acquisitionLinks(row.candidate)});
export async function queueLiteratureAcquisition(projectId,candidate,reason,sourceJobId=null) {
  await assertChatProject(projectId,undefined,true);
  if(!candidate?.title)throw new Error('Paper title is required');
  // Keep acquisition metadata, not old full-text passages or model context.
  candidate=Object.fromEntries(['title','landingUrl','url','fullTextUrl','fullTextVersion','access','scholar','screening','screeningReason','candidateHash'].filter(key=>candidate[key]!=null).map(key=>[key,candidate[key]]).concat([['doi',normalizePaperDoi(candidate.doi)]]));
  const state=['source-mismatch','file-too-large','invalid-pdf'].includes(reason)?'manual-needed':'browser-queued';
  const retryAfter=new Date(Date.now()+(reason==='rate-limited'?10*60000:0));
  const result=await query(`INSERT INTO literature_acquisition_tasks(id,project_id,paper_key,candidate,source_job_id,state,reason,retry_after,events)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(project_id,paper_key) DO UPDATE SET
    candidate=literature_acquisition_tasks.candidate||EXCLUDED.candidate RETURNING *`,[
    `ACQ-${crypto.randomUUID()}`,projectId,acquisitionKey(candidate),candidate,sourceJobId,state,reason,retryAfter,JSON.stringify([event('automatic-failed',reason),event(state,reason)])]);
  return view(result.rows[0]);
}

export async function listLiteratureAcquisitions(projectId) {
  await assertChatProject(projectId);
  const result=await query('SELECT * FROM literature_acquisition_tasks WHERE project_id=$1 ORDER BY updated_at DESC',[projectId]);
  return {tasks:result.rows.map(view)};
}
export async function exportLiteratureAcquisitions(projectId){return acquisitionCsv((await listLiteratureAcquisitions(projectId)).tasks);}

export async function importMatchingAcquisition(projectId,filename,bytes) {
  const tasks=(await listLiteratureAcquisitions(projectId)).tasks.filter(task=>!['ready','importing'].includes(task.state));
  if(!tasks.length)return null;
  let text;try{text=await acquiredPdfIdentity(bytes);}catch{return null;}
  const matching=tasks.filter(task=>identityMatches(task.candidate,text));
  if(matching.length!==1)return null;
  return importLiteratureAcquisition(projectId,matching[0].id,filename,bytes);
}

// The browser sends only PDFs from the folder explicitly selected by the user.
// Unknown identities remain in the browser inbox until the user assigns them.
export async function importDownloadedLiterature(projectId,filename,bytes,{taskId=null,standalone=false}={}) {
  await assertChatProject(projectId,undefined,true);
  const safeName=String(filename||'').split(/[\\/]/).at(-1).replace(/[\u0000-\u001f]/g,'').slice(0,240);
  if(!/\.pdf$/i.test(safeName))throw new Error('请选择 PDF 文件');
  const text=await acquiredPdfIdentity(bytes);
  const digest=crypto.createHash('sha256').update(bytes).digest('hex');
  const existing=(await getProjectLiterature(projectId)).documents.find(doc=>doc.sha256===digest&&doc.lifecycleStatus==='active');
  const tasks=(await listLiteratureAcquisitions(projectId)).tasks;
  const importTask=async(task,confirmed=false)=>{
    if(task.state==='ready'&&task.document_id)return {state:'imported',documentId:task.document_id,documentStatus:task.document_status,taskId:task.id,reused:true};
    if(task.state==='importing')return {state:'waiting'};
    try{
      const document=await importLiteratureAcquisition(projectId,task.id,safeName,bytes,{confirmed});
      return {state:document.status==='failed'?'failed':'imported',documentId:document.id,documentStatus:document.status,taskId:task.id};
    }catch(error){
      const current=(await listLiteratureAcquisitions(projectId)).tasks.find(item=>item.id===task.id);
      if(current?.state==='ready'&&current.document_id)return {state:'imported',documentId:current.document_id,documentStatus:current.document_status,taskId:current.id,reused:true};
      if(current?.state==='importing')return {state:'waiting'};
      throw error;
    }
  };
  if(taskId){
    const task=tasks.find(item=>item.id===taskId);if(!task)throw new Error('Paper not found in this project');
    return importTask(task,true);
  }
  const matches=tasks.filter(task=>identityMatches(task.candidate,text));
  if(matches.length===1){
    const task=matches[0];
    return importTask(task);
  }
  if(existing&&existing.status!=='failed')return {state:'imported',documentId:existing.id,documentStatus:existing.status,reused:true};
  if(standalone){
    const document=await ingestLiteratureDocument(projectId,{originalFilename:safeName,title:safeName.replace(/\.pdf$/i,''),doi:''},bytes);
    return {state:document.status==='failed'?'failed':'imported',documentId:document.id,documentStatus:document.status};
  }
  return {state:'needs-match',matchingTaskIds:matches.map(task=>task.id),preview:text.slice(0,450)};
}

export async function markAcquisitionDocument(projectId,paper,document) {
  await query(`UPDATE literature_acquisition_tasks SET state='ready',reason='imported',document_id=$3,document_status=$4,
    lease_token=NULL,lease_until=NULL,updated_at=NOW(),events=events||$5::jsonb WHERE project_id=$1 AND paper_key=$2 AND state<>'importing'`,
  [projectId,acquisitionKey(paper),document.id,document.status,JSON.stringify([event('ready','automatic-or-project-reuse')])]);
}

// Bringing older failed attempts into the new queue is an explicit operation;
// read-only page refreshes never launch downloads for historical projects.
export async function recoverLiteratureAcquisitions(projectId) {
  await assertChatProject(projectId,undefined,true);
  const rows=await query(`SELECT id,progress,result FROM research_chat_jobs WHERE project_id=$1 ORDER BY sequence DESC LIMIT 50`,[projectId]);
  const known=new Map();
  for(const job of rows.rows){
    for(const paper of job.progress?.researchState?.papers||job.result?.researchState?.papers||[])if(!known.has(acquisitionKey(paper)))known.set(acquisitionKey(paper),{paper,jobId:job.id});
    for(const paper of job.progress?.literatureAcquisition||job.result?.literatureAcquisition||[])if(!known.has(acquisitionKey(paper)))known.set(acquisitionKey(paper),{paper,jobId:job.id});
  }
  const documents=(await getProjectLiterature(projectId)).documents;
  let added=0;
  for(const {paper,jobId} of known.values())if((paper.status==='failed'||['full-text-not-found','pdf-url-unavailable'].includes(paper.reasonCode))&&!documents.some(doc=>doc.status!=='failed'&&acquisitionKey(doc)===acquisitionKey(paper))){
    await queueLiteratureAcquisition(projectId,paper,paper.reasonCode||'acquisition-failed',jobId);added++;
  }
  return {added,...await listLiteratureAcquisitions(projectId)};
}

export async function controlLiteratureAcquisition(projectId,id,action) {
  await assertChatProject(projectId,undefined,true);
  if(!['browser','manual'].includes(action))throw new Error('Unknown acquisition action');
  const result=await query(`UPDATE literature_acquisition_tasks SET state=$3,reason=$4,lease_token=NULL,lease_until=NULL,updated_at=NOW(),
    events=events||$5::jsonb WHERE project_id=$1 AND id=$2 AND state NOT IN ('ready','importing','browser-running')
    AND ($3='manual-needed' OR retry_after<=NOW()) RETURNING *`,[projectId,id,action==='browser'?'browser-queued':'manual-needed',action==='browser'?'researcher-retry':'researcher-download',JSON.stringify([event(action==='browser'?'browser-queued':'manual-needed','researcher-choice')])]);
  if(!result.rows.length)throw new Error('任务正在处理、已导入或处于访问冷却期，请刷新状态后再操作。');
  return view(result.rows[0]);
}

async function completeImport(task,bytes,filename,{confirmed=false,ingest=ingestLiteratureDocument}={}) {
  await validateAcquiredPdf(bytes,task.candidate,{confirmed});
  return withTransaction(async client=>{
    const current=await client.query('SELECT * FROM literature_acquisition_tasks WHERE id=$1 AND project_id=$2 FOR UPDATE',[task.id,task.project_id]);
    if(!current.rows[0]||current.rows[0].lease_token!==task.lease_token)throw new Error('Acquisition task changed; refresh and retry');
    await assertChatProject(task.project_id,client,true);
    const doc=await ingest(task.project_id,{title:task.candidate.title,doi:task.candidate.doi||'',originalFilename:filename},bytes);
    const state=doc.status==='failed'?'manual-needed':'ready';
    await client.query(`UPDATE literature_acquisition_tasks SET state=$2,reason=$3,document_id=$4,document_status=$5,lease_token=NULL,lease_until=NULL,
      updated_at=NOW(),events=events||$6::jsonb WHERE id=$1`,[task.id,state,doc.status==='failed'?'pdf-parsing-failed':'imported',doc.id,doc.status,JSON.stringify([event(state,confirmed?'researcher-confirmed-import':doc.status)])]);
    return doc;
  });
}

export async function importLiteratureAcquisition(projectId,id,filename,bytes,{confirmed=false}={}) {
  await assertChatProject(projectId,undefined,true);
  const token=crypto.randomUUID();
  const claimed=await query(`UPDATE literature_acquisition_tasks SET state='importing',lease_token=$3,lease_until=NOW()+INTERVAL '5 minutes',updated_at=NOW()
    WHERE id=$1 AND project_id=$2 AND state NOT IN ('ready','importing') RETURNING *`,[id,projectId,token]);
  if(!claimed.rows[0])throw new Error('任务已导入或正在导入，请刷新后查看。');
  try{return await completeImport(claimed.rows[0],bytes,String(filename||'paper.pdf').split(/[\\/]/).at(-1),{confirmed});}
  catch(error){await failAcquisition(claimed.rows[0],error.code==='PAPER_IDENTITY_UNCONFIRMED'?'source-mismatch':'import-failed');throw error;}
}

async function failAcquisition(task,reason) {
  await query(`UPDATE literature_acquisition_tasks SET state='manual-needed',reason=$3,lease_token=NULL,lease_until=NULL,updated_at=NOW(),
    retry_after=CASE WHEN $3='rate-limited' THEN NOW()+INTERVAL '10 minutes' ELSE retry_after END,events=events||$4::jsonb
    WHERE id=$1 AND lease_token=$2`,[task.id,task.lease_token,reason,JSON.stringify([event('manual-needed',reason)])]);
}

export async function processNextLiteratureAcquisition({acquire=acquireWithBrowser,ingest,signal}={}) {
  const token=crypto.randomUUID();
  const result=await query(`UPDATE literature_acquisition_tasks SET state='browser-running',lease_token=$1,lease_until=NOW()+INTERVAL '3 minutes',updated_at=NOW(),
    events=events||$2::jsonb WHERE id=(SELECT a.id FROM literature_acquisition_tasks a JOIN projects p ON p.id=a.project_id
    WHERE p.status='active' AND p.mode<>'public-sandbox' AND ((a.state='browser-queued' AND a.retry_after<=NOW()) OR (a.state='browser-running' AND a.lease_until<NOW()))
    ORDER BY a.created_at FOR UPDATE OF a SKIP LOCKED LIMIT 1) RETURNING *`,[token,JSON.stringify([event('browser-running','browser-started')])]);
  const task=result.rows[0];if(!task)return false;
  try {
    const obtained=await acquire(task.candidate,{signal,onEvent:async(reason,url)=>{
      const active=await query(`UPDATE literature_acquisition_tasks SET events=events||$3::jsonb,updated_at=NOW() WHERE id=$1 AND lease_token=$2`,[task.id,token,JSON.stringify([event('browser-running',reason,url)])]);
      if(!active.rowCount)throw new Error('Acquisition task superseded or stopped');
    }});
    if(obtained.bytes)await completeImport(task,obtained.bytes,'browser-paper.pdf',{ingest});
    else await failAcquisition(task,obtained.reason||'browser-no-full-text');
  }catch(error){await failAcquisition(task,error.code==='PAPER_IDENTITY_UNCONFIRMED'?'source-mismatch':/executable|browserType.launch|channel.*not found/i.test(error.message)?'browser-unavailable':'browser-failed');}
  return true;
}

export function startLiteratureAcquisitionLoop() {
  let running=false,stopped=false;const controller=new AbortController();
  const tick=async()=>{if(running||stopped)return;running=true;try{
    // A crashed manual upload is recoverable rather than permanently locked.
    await query(`UPDATE literature_acquisition_tasks SET state='manual-needed',reason='import-interrupted',lease_token=NULL,lease_until=NULL WHERE state='importing' AND lease_until<NOW()`);
    await processNextLiteratureAcquisition({signal:controller.signal});
  }catch(error){console.error('Literature acquisition worker:',error.code||error.name);}finally{running=false;}};
  const timer=setInterval(tick,3000);timer.unref();
  return ()=>{stopped=true;clearInterval(timer);controller.abort();};
}
