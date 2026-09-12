import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access,mkdtemp,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {readStructureAsset,documentParserSettings} from './literature-structure-service.mjs';
import {validateMolecularPredictions,MOLECULAR_IMAGE_PROFILE} from './molecular-image-policy.mjs';
import {queueMolecularImages,claimMolecularImage,finishMolecularImage,currentMolecularRegions,molecularImageAlive} from '../repositories/molecular-image-repository.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
export async function molecularImageStatus(){
 if(process.env.AUTO_R_ENABLE_MOLECULAR_IMAGES==='false')return {available:false,profile:MOLECULAR_IMAGE_PROFILE,reason:'disabled'};
 try{await Promise.all(['molparser-mobile/model.safetensors','molparser-mobile/config.json','molparser-mobile/modeling_molparser_mobile.py','molparser-mobile/image_processing_molparser_mobile.py','molparser-mobile/tokenization_molparser_mobile.py','molparser-mobile/tokenizer_config.json','moldet-v2/moldet_v2_yolo11n_640_general.onnx'].map(p=>access(path.join(root,'runtime/models',p))));return {available:true,profile:MOLECULAR_IMAGE_PROFILE,scope:'non-commercial research; image candidates require verification'};}catch{return {available:false,profile:MOLECULAR_IMAGE_PROFILE,reason:'local-model-assets-not-prepared'};}
}
export async function runMolecularImage(job,{signal,run}={}){
 const current=(await currentMolecularRegions(undefined,job.project_id,job.document_id)).some(r=>r.chunk_set_id===job.chunk_set_id&&r.region.id===job.image_id&&r.region.assetHash===job.asset_hash);if(!current)throw Object.assign(new Error('Molecular source changed before recognition'),{code:'MOLECULAR_SOURCE_CHANGED'});
 const bytes=await readStructureAsset(job.project_id,job.document_id,job.extraction_id,job.input.filename);if(createHash('sha256').update(bytes).digest('hex')!==job.asset_hash)throw Object.assign(new Error('Molecular image bytes changed'),{code:'MOLECULAR_SOURCE_CHANGED'});const scratch=await mkdtemp(path.join(os.tmpdir(),'auto-r-molecule-'));
 try{const filename=path.join(scratch,'region.png');await writeFile(filename,bytes);
  const output=run?await run(filename):await new Promise((resolve,reject)=>{
   const child=spawn(documentParserSettings().python,['-I','-B',path.join(root,'services/document-parser/molecular_region.py')],{cwd:scratch,signal,env:{PATH:process.env.PATH,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false',OMP_NUM_THREADS:'4'},stdio:['pipe','pipe','pipe']});let out='',error='';const timer=setTimeout(()=>child.kill('SIGTERM'),90000);
   child.stdout.on('data',b=>{out+=b;if(out.length>2000000)child.kill('SIGTERM');});child.stderr.on('data',b=>{error=(error+b).slice(-4000);});child.on('error',reject);child.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(Object.assign(new Error('Local molecular image recognition failed'),{code:'MOLECULAR_RECOGNITION_FAILED'}));try{resolve(JSON.parse(out.trim().split('\n').at(-1)));}catch(e){reject(e);}});child.stdin.end(JSON.stringify({images:[filename],detect:true,consistency:true}));
  });signal?.throwIfAborted();const currentBytes=await readStructureAsset(job.project_id,job.document_id,job.extraction_id,job.input.filename);if(createHash('sha256').update(currentBytes).digest('hex')!==job.asset_hash)throw Object.assign(new Error('Molecular image changed during recognition'),{code:'MOLECULAR_SOURCE_CHANGED'});return validateMolecularPredictions(output,{requireConsistency:true});
 }finally{await rm(scratch,{recursive:true,force:true});}
}
export async function processMolecularImage(deps={}){const job=await(deps.claim||claimMolecularImage)();if(!job)return false;const controller=new AbortController(),signal=AbortSignal.any([controller.signal,...(deps.signal?[deps.signal]:[])]);let checking=false;const timer=setInterval(async()=>{if(checking)return;checking=true;try{if(!await molecularImageAlive(job))controller.abort();}catch{controller.abort();}finally{checking=false;}},1000);timer.unref();try{const result=await(deps.run||runMolecularImage)(job,{signal});signal.throwIfAborted();await(deps.finish||finishMolecularImage)(job,'completed',result);}catch(error){await(deps.finish||finishMolecularImage)(job,'failed',null,error.code||'MOLECULAR_RECOGNITION_FAILED');}finally{clearInterval(timer);}return true;}
export function startMolecularImageLoop(){let busy=false,stopped=false;const controller=new AbortController();const tick=async()=>{if(busy||stopped)return;busy=true;try{if((await molecularImageStatus()).available){await queueMolecularImages();if(!stopped)await processMolecularImage({signal:controller.signal});}}catch(e){console.error('Molecule recognition deferred:',e.code||e.name);}finally{busy=false;}};const timer=setInterval(tick,7000);timer.unref();return()=>{stopped=true;clearInterval(timer);controller.abort();};}
