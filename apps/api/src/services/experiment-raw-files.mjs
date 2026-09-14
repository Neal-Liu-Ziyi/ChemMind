import crypto from 'node:crypto';
import path from 'node:path';
import {mkdir,writeFile,readFile,realpath} from 'node:fs/promises';
import {query} from '../repositories/database.mjs';
import {getLiteratureStorageRoot} from './literature-service.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
export const RAW_RESULT_MAX_BYTES=25*1024*1024;
const root=()=>path.join(path.dirname(getLiteratureStorageRoot()),'experiment-raw');
export async function uploadExperimentRawFile(projectId,filename,bytes){
 const p=(await query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active'",[projectId])).rows[0];if(!p)throw new Error('Select an active research project');
 const name=path.basename(String(filename||'').replaceAll('\\','/')).replace(/[\u0000-\u001f]/g,'').slice(0,240),ext=path.extname(name).toLowerCase();
 if(!name||!bytes.length||bytes.length>RAW_RESULT_MAX_BYTES||!['.csv','.tsv','.txt','.json','.xlsx','.pdf','.png','.jpg','.jpeg','.mzml','.cdf','.jdx','.raw','.zip'].includes(ext))throw new Error('请上传不超过 25 MB 的研究数据文件。');
 if(['.csv','.tsv','.txt','.json'].includes(ext)){const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(text.includes('\0')||!scanForSensitiveData({text}).safe)throw new Error('文本数据需要有效 UTF-8，且不能包含凭据。');}
 const sha256=crypto.createHash('sha256').update(bytes).digest('hex'),directory=crypto.createHash('sha256').update(projectId).digest('hex').slice(0,24),storagePath=`${directory}/${sha256}.original`;
 await mkdir(path.join(root(),directory),{recursive:true});await writeFile(path.join(root(),storagePath),bytes,{mode:0o600});
 const row=(await query("INSERT INTO experiment_raw_files(id,project_id,filename,media_type,byte_size,sha256,storage_path) VALUES($1,$2,$3,'application/octet-stream',$4,$5,$6) ON CONFLICT(project_id,sha256) DO NOTHING RETURNING id,filename,byte_size,sha256,created_at",[`RAW-${crypto.randomUUID()}`,projectId,name,bytes.length,sha256,storagePath])).rows[0];
 return row||(await query('SELECT id,filename,byte_size,sha256,created_at FROM experiment_raw_files WHERE project_id=$1 AND sha256=$2',[projectId,sha256])).rows[0];
}
export async function readExperimentRawFile(projectId,fileId,{signal}={}){
 signal?.throwIfAborted();
 const row=(await query('SELECT * FROM experiment_raw_files WHERE project_id=$1 AND id=$2',[projectId,fileId])).rows[0];signal?.throwIfAborted();if(!row)throw new Error('原始文件不属于当前项目。');
 if(!/^[a-f0-9]{24}\/[a-f0-9]{64}\.original$/.test(row.storage_path))throw new Error('Invalid result storage path');
 const base=await realpath(root()),target=await realpath(path.join(base,row.storage_path));if(!target.startsWith(base+path.sep))throw new Error('Result path outside managed storage');
 signal?.throwIfAborted();const contents=await readFile(target,{signal:signal||undefined});signal?.throwIfAborted();if(crypto.createHash('sha256').update(contents).digest('hex')!==row.sha256)throw new Error('原始文件校验值已改变，请恢复正确文件后继续。');
 return {...row,contents};
}
export async function listExperimentRawFiles(projectId){return (await query('SELECT id,filename,byte_size,sha256,created_at FROM experiment_raw_files WHERE project_id=$1 ORDER BY created_at DESC LIMIT 100',[projectId])).rows;}
