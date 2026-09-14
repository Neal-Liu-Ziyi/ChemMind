import {spawn} from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile,realpath,stat,unlink} from 'node:fs/promises';
import {getLiteratureStorageRoot,getProjectLiteratureFile} from './literature-service.mjs';
import {normalizeDocling,structureHash} from './literature-structure-policy.mjs';
import {prepareLiteratureChunks} from '../repositories/literature-chunk-repository.mjs';
import {claimDocumentStructure,publishDocumentStructure,failDocumentStructure,getDocumentStructure,updateStructureProgress,structureLeaseActive} from '../repositories/literature-structure-repository.mjs';
import {parserFailure} from './parser-failure-policy.mjs';
import {documentParserSettings} from './document-parser-settings.mjs';
export {documentParserSettings} from './document-parser-settings.mjs';
const activeParsers=new Map();
export function abortDocumentParsers(ids){for(const id of ids)activeParsers.get(id)?.abort(new Error('Researcher stopped parsing'));}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const outputRoot=()=>path.join(path.dirname(getLiteratureStorageRoot()),'structure');
async function runParser(job,source,out,signal){
  const settings=documentParserSettings();
  const executable=await realpath(settings.python);
  if(path.basename(path.dirname(path.dirname(executable)))!=='autoresearch')throw new Error('Use the shared autoresearch Python runtime');
  await new Promise((resolve,reject)=>{
    const child=spawn(executable,['-I','-B',path.join(root,'services/document-parser/worker.py'),source,out,'--device',job.profile.device||'cpu',...(job.profile.formula===false?['--defer-formulas']:[]),...(job.profile.nativeVisibility?['--native-visibility']:[])],{cwd:out,
      env:{PATH:path.dirname(executable)+':/usr/bin:/bin',HOME:out,TMPDIR:out,HF_HOME:settings.modelCache,HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',TRANSFORMERS_OFFLINE:'1',OMP_NUM_THREADS:'4',TOKENIZERS_PARALLELISM:'false'},signal,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']});
    const killGroup=()=>{try{if(process.platform!=='win32')process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}};
    signal?.addEventListener('abort',killGroup,{once:true});
    let size=0,stderr='',pending='',timedOut=false,outputExceeded=false;let updates=Promise.resolve();const timer=setTimeout(()=>{timedOut=true;killGroup();},15*60*1000);
    child.stdout.on('data',chunk=>{size+=chunk.length;if(size>2*1024*1024){outputExceeded=true;killGroup();return;}pending+=chunk.toString();const lines=pending.split('\n');pending=lines.pop();for(const line of lines)try{const event=JSON.parse(line);if(event.type==='progress')updates=updates.then(()=>updateStructureProgress(job,event.phase,event.completedPages??null,event.totalPages??null,event.runtime||{})).catch(()=>{});}catch{/* Library messages are not progress. */}});
    child.stderr.on('data',chunk=>{size+=chunk.length;stderr=(stderr+chunk.toString()).slice(-2000);if(size>2*1024*1024){outputExceeded=true;killGroup();}});
    child.on('error',error=>{clearTimeout(timer);killGroup();signal?.removeEventListener('abort',killGroup);reject(error);});
    child.on('close',async(code,terminationSignal)=>{clearTimeout(timer);signal?.removeEventListener('abort',killGroup);await updates;code===0&&!signal?.aborted?resolve():reject(parserFailure({timedOut,outputExceeded,aborted:signal?.aborted,signal:terminationSignal,exitCode:code,stderr}));});
  }).catch(async error=>{await writeFile(path.join(out,'failure.json'),JSON.stringify({code:error.code||'parser-failed',message:error.message,detail:error.detail||null})).catch(()=>{});throw error;});
  const file=path.join(out,'output.json');if((await stat(file)).size>64*1024*1024)throw new Error('Parser output exceeded 64 MB');
  return JSON.parse(await readFile(file,'utf8'));
}
export async function processNextDocumentStructure({parse=runParser,signal}={}){
  const job=await claimDocumentStructure();if(!job)return false;
  const controller=new AbortController(),forwardAbort=()=>controller.abort(signal?.reason);signal?.addEventListener('abort',forwardAbort,{once:true});if(signal?.aborted)forwardAbort();activeParsers.set(job.id,controller);
  let checking=false;
  const leaseCheck=setInterval(async()=>{if(checking)return;checking=true;try{if(!await structureLeaseActive(job))controller.abort(new Error('Parser stopped or lease lost'));}catch{controller.abort(new Error('Parser lease could not be checked'));}finally{checking=false;}},2000);leaseCheck.unref();
  let scratchSource;
  try{
    await updateStructureProgress(job,'preparing');
    const {contents}=await getProjectLiteratureFile(job.requested_project_id,job.document_id);
    if(crypto.createHash('sha256').update(contents).digest('hex')!==job.source_sha256)throw new Error('Stored source hash mismatch');
    const directory=path.join(outputRoot(),job.id,job.lease_token);await mkdir(directory,{recursive:true,mode:0o700});
    const source=path.join(directory,'source.pdf');scratchSource=source;await writeFile(source,contents,{flag:'wx'});
    const payload=await parse(job,source,directory,controller.signal);
    controller.signal.throwIfAborted();
    if(payload.sourceHash!==job.source_sha256)throw new Error('Parser source hash mismatch');
    if(payload.producer?.docling!==job.profile.parserVersion||payload.producer?.models!==job.profile.modelsVersion)throw new Error('Parser profile mismatch');
    if(job.profile.nativeVisibility&&(payload.producer?.nativeVisibility!==job.profile.nativeVisibility||!Array.isArray(payload.nativeVisibilityRepairs)))throw new Error('Parser native visibility profile mismatch');
    let total=0;
    for(const asset of payload.assets||[]){
      if(!/^asset-\d+\.png$/.test(asset.filename))throw new Error('Invalid asset filename');
      const filename=path.join(directory,asset.filename),resolved=await realpath(filename);
      if(resolved!==filename)throw new Error('Parser asset cannot be a symlink');
      const bytes=await readFile(filename);total+=bytes.length;if(total>128*1024*1024)throw new Error('Parser assets exceeded limit');
      const {createHash}=await import('node:crypto');if(createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw new Error('Parser asset hash mismatch');
    }
    if(job.profile.formula===false&&payload.producer?.formulaEnrichment!==false)throw new Error('Parser formula profile mismatch');
    const normalized=normalizeDocling(payload.document,{extractionId:job.id,documentId:job.document_id,sourceHash:payload.sourceHash,assets:payload.assets,pageGeometry:payload.pageGeometry,formulaEnrichment:job.profile.formula!==false,nativeVisibilityRepairs:payload.nativeVisibilityRepairs||[]});
    // PostgreSQL JSONB cannot contain NUL. The untouched parser output remains on
    // disk; the persisted view removes only this unsupported code point.
    const model=JSON.parse(JSON.stringify(normalized).replaceAll('\\u0000',''));
    model.summary.runtime=payload.runtime||{selectedDevice:job.profile.device||'cpu',stageDevices:{}};
    for(const block of model.blocks)block.contentHash=structureHash({...block,contentHash:undefined});
    const serialized=JSON.stringify(model);await writeFile(path.join(directory,'structure.json'),serialized);
    await updateStructureProgress(job,'saving');
    const published=await publishDocumentStructure(job,model,path.relative(outputRoot(),directory),structureHash(serialized));
    clearInterval(leaseCheck);activeParsers.delete(job.id);
    if(published){
      try{await (await import('./document-enrichment-service.mjs')).enrichDocumentContent(job.requested_project_id,job.document_id,job.id);}
      catch(error){console.error('Document enrichment retained for retry:',error.code||error.name);}
      await updateStructureProgress(job,'chunking');
      try{await prepareLiteratureChunks(job.requested_project_id,job.document_id,job.id);await updateStructureProgress(job,'completed');}
      catch(error){await updateStructureProgress(job,'chunks-failed');console.error('Chunk preparation failed; structure retained:',error.code||error.name);}
    }
  }catch(error){await updateStructureProgress(job,'failed').catch(()=>{});await failDocumentStructure(job,error.message,error.code||'parser-failed');}
  finally{clearInterval(leaseCheck);activeParsers.delete(job.id);signal?.removeEventListener('abort',forwardAbort);if(scratchSource)await unlink(scratchSource).catch(()=>{});}
  return true;
}
export async function readStructureAsset(projectId,documentId,extractionId,filename){
  if(!/^asset-\d+\.png$/.test(filename))throw new Error('Invalid asset');
  const extraction=await getDocumentStructure(projectId,documentId,extractionId);
  const asset=extraction.blocks.flatMap(b=>b.content.assets||[]).find(a=>a.filename===filename);if(!asset||!extraction.storage_path)throw new Error('Asset not found');
  const target=path.resolve(outputRoot(),extraction.storage_path,filename);
  if(!target.startsWith(path.resolve(outputRoot())+path.sep)||await realpath(target)!==target)throw new Error('Invalid stored asset path');
  const bytes=await readFile(target);const {createHash}=await import('node:crypto');if(createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw new Error('Stored asset changed');return bytes;
}
export function startDocumentStructureLoop(){
  const controller=new AbortController();let busy=false,stopped=false;
  const timer=setInterval(async()=>{if(stopped||busy||!documentParserSettings().enabled)return;busy=true;try{await processNextDocumentStructure({signal:controller.signal});}catch(error){console.error('Document structure worker:',error.code||error.name);}finally{busy=false;}},4000);timer.unref();
  return ()=>{stopped=true;clearInterval(timer);controller.abort();};
}
