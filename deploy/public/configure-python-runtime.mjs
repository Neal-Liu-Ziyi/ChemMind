// Configure only local Python paths after dependency/model validation. API
// provider settings and all unrelated .env lines are preserved byte-for-byte.
import {readFile,writeFile,rename,lstat,access} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {parseEnv} from 'node:util';
import path from 'node:path';
import os from 'node:os';
const root=process.cwd(),python=path.join(os.homedir(),'miniforge3/envs/autoresearch/bin/python');
const cache=path.join(root,'runtime/models/docling-cache'),ocr='/opt/auto-r/paddleocr/models';
const probe=JSON.parse((await promisify(execFile)(python,['-I','-c','import json,sys,sysconfig,importlib.metadata as m; print(json.dumps({"python":sys.version.split()[0],"sitePackages":sysconfig.get_paths()["purelib"],"docling":m.version("docling"),"paddle":m.version("paddlepaddle")}))'])).stdout);
if(!probe.python.startsWith('3.11.')||probe.docling!=='2.126.0'||probe.paddle!=='3.2.1')throw new Error('Shared runtime compatibility check failed');
for(const file of ['models--docling-project--docling-layout-heron/refs/main','models--docling-project--docling-models/refs/v2.3.0'])await access(path.join(cache,'hub',file));
for(const name of ['PP-OCRv5_mobile_det','en_PP-OCRv5_mobile_rec'])await access(path.join(ocr,name,'inference.json'));
const updates={AUTO_R_PYTHON_EXECUTABLE:python,AUTO_R_PADDLE_OCR_PYTHON:python,AUTO_R_PADDLE_OCR_SITE_PACKAGES:probe.sitePackages,AUTO_R_PADDLE_OCR_MODEL_ROOT:ocr,AUTO_R_DOCLING_MODEL_CACHE:cache,AUTO_R_ENABLE_DOCUMENT_STRUCTURE:'true'};
if(!process.argv.includes('--apply')){console.log(JSON.stringify({updates,probe,applied:false}));process.exit(0);}
const file=path.join(root,'.env');if((await lstat(file)).isSymbolicLink())throw new Error('Refuse symbolic-link configuration');
const before=await readFile(file,'utf8'),values=parseEnv(before);
const names=new Set(Object.keys(updates));
const kept=before.split(/(?<=\n)/).filter(line=>{const m=line.match(/^\s*(?:export\s+)?([A-Z_]+)\s*=/);return !m||!names.has(m[1]);}).join('');
const after=kept+(kept.endsWith('\n')?'':'\n')+Object.entries(updates).map(([k,v])=>`${k}=${v}\n`).join('');
const next=parseEnv(after);
for(const [key,value] of Object.entries(values))if(!names.has(key)&&next[key]!==value)throw new Error('Unrelated setting changed');
const backup=file+'.before-python-'+randomUUID();await writeFile(backup,before,{flag:'wx',mode:0o600});
const temp=file+'.python-'+randomUUID()+'.tmp';await writeFile(temp,after,{flag:'wx',mode:0o600});
if(await readFile(file,'utf8')!==before)throw new Error('Configuration changed during update');
await rename(temp,file);console.log(JSON.stringify({applied:true,backup,updates,apiConfigurationPreserved:true}));
