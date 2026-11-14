import {spawn} from 'node:child_process';
import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {mcpError} from './mcp-policy.mjs';
export async function parseMcpDataset(payload,{experimental=false}={}){
 if(typeof payload.base64!=='string'||payload.base64.length>14_000_000||!/^[-\w .\u0080-\uffff]+\.(csv|tsv|xlsx)$/i.test(payload.filename||''))throw mcpError('请选择不超过 10 MB 的 CSV／TSV／XLSX 文件。');
 return new Promise((resolve,reject)=>{
  const script=experimental?'experimental_workbook.py':'mcp_dataset.py';
  const proc=spawn(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B',new URL(`../../../../services/document-parser/${script}`,import.meta.url).pathname],{stdio:['pipe','pipe','pipe']}),chunks=[];let size=0;
  const timer=setTimeout(()=>{proc.kill('SIGKILL');reject(mcpError('表格解析超时。'));},30000);
  proc.stdout.on('data',b=>{size+=b.length;if(size>12_000_000){proc.kill('SIGKILL');reject(mcpError('表格内容过大。'));}else chunks.push(b);});proc.stderr.resume();proc.stdin.on('error',()=>{});
  proc.on('error',()=>{clearTimeout(timer);reject(mcpError('共享 Python 解析环境不可用。',503));});
  proc.on('close',()=>{clearTimeout(timer);try{const result=JSON.parse(Buffer.concat(chunks).toString());if(result.error)reject(mcpError(result.error));else resolve(result);}catch{reject(mcpError('无法解析该表格。'));}});proc.stdin.end(JSON.stringify(payload));
 });
}
