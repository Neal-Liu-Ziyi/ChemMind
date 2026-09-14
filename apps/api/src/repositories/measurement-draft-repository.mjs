import {query,withTransaction} from './database.mjs';
import {validateMeasurementDraft} from '../services/measurement-draft-policy.mjs';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
async function scope(client,projectId,key,write=false){
 validateMeasurementDraft(key,null);
 const p=(await client.query(`SELECT p.id,p.status,p.mode,p.deleted_at,g.status AS program_status,g.deleted_at AS program_deleted FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 ${write?'FOR UPDATE OF p FOR SHARE OF g':''}`,[projectId])).rows[0];
 if(!p||p.deleted_at||p.program_deleted)throw new Error('当前项目不可用。');
 const editable=p.status==='active'&&p.program_status==='active'&&p.mode!=='public-sandbox';if(write&&!editable)throw new Error('当前项目不可编辑。');
 const w=(await client.query('SELECT experiments FROM research_workspaces WHERE project_id=$1',[projectId])).rows[0];
 const experiments=w?.experiments||[];if(key!=='batch'&&!experiments.some(e=>e.id===key.slice(7)&&e.protocol?.designRun))throw new Error('草稿不属于当前项目的分组实验。');
 return {editable,experiments};
}
const publicDraft=(row,editable)=>({version:row?.version||0,data:row?.data??null,updatedAt:row?.updated_at||null,editable,formalRecordsWritten:false});
export async function getMeasurementDraft(projectId,key){const current=await scope({query},projectId,key);const row=(await query('SELECT * FROM measurement_input_drafts WHERE project_id=$1 AND draft_key=$2',[projectId,key])).rows[0];return publicDraft(row,current.editable);}
export async function saveMeasurementDraft(projectId,key,payload){
 if(!Number.isInteger(payload?.expectedVersion)||payload.expectedVersion<0||!/^[A-Za-z0-9_-]{8,100}$/.test(payload.requestId||''))throw new Error('草稿版本或请求无效。');
 const data=validateMeasurementDraft(key,payload.data),requestHash=experimentHash({key,data,expectedVersion:payload.expectedVersion});
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const current=await scope(client,projectId,key,true),row=(await client.query('SELECT * FROM measurement_input_drafts WHERE project_id=$1 AND draft_key=$2 FOR UPDATE',[projectId,key])).rows[0];
  if(row?.request_id===payload.requestId){if(row.request_hash!==requestHash)throw new Error('同一草稿请求不能修改内容。');return publicDraft(row,true);}
  if((row?.version||0)!==payload.expectedVersion)throw Object.assign(new Error('其他页面已更新此草稿。你的输入仍保留，请先读取最新草稿再核对。'),{code:'MEASUREMENT_DRAFT_CONFLICT'});
  const rows=data?(key==='batch'?data.rows:[{experimentId:key.slice(7),input:data.input}]):[];
  if(rows.some(r=>!current.experiments.some(e=>e.id===r.experimentId&&e.protocol?.designRun)))throw new Error('批量草稿含其他项目或不可用实验。');
  const files=new Map();for(const r of rows)for(const f of r.input.files){if(files.has(f.fileId)&&files.get(f.fileId)!==f.sha256)throw new Error('草稿中同一文件版本不一致。');files.set(f.fileId,f.sha256);}
  if(data?.fileId&&!files.has(data.fileId)){const found=(await client.query('SELECT sha256 FROM experiment_raw_files WHERE project_id=$1 AND id=$2',[projectId,data.fileId])).rows[0];if(!found)throw new Error('草稿原文件不属于当前项目。');files.set(data.fileId,found.sha256);}
  if(files.size){const found=(await client.query('SELECT id,sha256 FROM experiment_raw_files WHERE project_id=$1 AND id=ANY($2::text[])',[projectId,[...files.keys()]])).rows;if(found.length!==files.size||found.some(f=>files.get(f.id)!==f.sha256))throw new Error('草稿原文件不属于当前项目或版本不一致。');}
  if(row&&experimentHash(row.data)===experimentHash(data))return publicDraft(row,true);
  const saved=(await client.query('INSERT INTO measurement_input_drafts(project_id,draft_key,version,data,request_id,request_hash) VALUES($1,$2,1,$3,$4,$5) ON CONFLICT(project_id,draft_key) DO UPDATE SET version=measurement_input_drafts.version+1,data=EXCLUDED.data,request_id=EXCLUDED.request_id,request_hash=EXCLUDED.request_hash,updated_at=NOW() RETURNING *',[projectId,key,data?JSON.stringify(data):null,payload.requestId,requestHash])).rows[0];
  return publicDraft(saved,true);
 });
}
