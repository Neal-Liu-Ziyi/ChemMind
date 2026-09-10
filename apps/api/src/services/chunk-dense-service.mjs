import {OllamaEmbeddingAdapter,normalizeEmbeddingVector} from '@auto-r/agent';
import {chunkDenseSettings,chunkDenseProfile,chunkEmbeddingInput,rankChunkVectors} from './chunk-dense-policy.mjs';
import {classifyResearchChunk} from './literature-retrieval-policy.mjs';
import {currentProjectChunks,currentChunkVectors,claimChunkIndex,saveChunkVectorBatch,finishChunkIndex,chunkIndexState,updateChunkIndexProgress} from '../repositories/chunk-dense-repository.mjs';
export function chunkDenseAdapter(config,timeoutMs=config.timeoutMs){return new OllamaEmbeddingAdapter({...config,timeoutMs,fetchImplementation:(url,options)=>fetch(url,{...options,redirect:'error'}),egressAuthorizer:async({url,method})=>{if(!(method==='GET'&&url===config.baseUrl+'/api/tags'||method==='POST'&&url===config.baseUrl+'/api/embed'))throw new Error('Chunk embedding egress denied');}});}
const eligible=(rows,profile)=>rows.map(row=>({row,input:chunkEmbeddingInput(row,profile)})).filter(v=>v.input);
export async function runChunkIndexTick(deps={}){
 const settings=(deps.settings||chunkDenseSettings)();if(!settings.enabled)return false;
 const job=await (deps.claim||claimChunkIndex)(deps.projectId);if(!job)return false;
 let profile,total=0,indexed=0,skipped=0;
 try{
  const adapter=deps.adapter||chunkDenseAdapter(settings),model=await adapter.inspectModel();profile=chunkDenseProfile(settings,model.digest);
  const rows=await (deps.rows||currentProjectChunks)(job.project_id),items=eligible(rows,profile);total=items.length;skipped=rows.length-total;
  const existing=await (deps.vectors||currentChunkVectors)(rows,profile.hash),keys=new Set(existing.map(v=>v.chunk_id+':'+v.input_hash));
  const pending=items.filter(i=>!keys.has(i.row.id+':'+i.input.hash));indexed=total-pending.length;
  await (deps.progress||updateChunkIndexProgress)(job,profile,{total,indexed,skipped});
  // Persist each batch so process restarts resume from actual stored vectors.
  for(let offset=0;offset<pending.length;offset+=settings.batchSize){
   const batch=pending.slice(offset,offset+settings.batchSize);const output=await adapter.embed({inputs:batch.map(v=>v.input.text)});
   if(output.vectors.length!==batch.length||(await adapter.inspectModel()).digest!==profile.modelDigest)throw new Error('Embedding model changed during build');
   const vectors=output.vectors.map(v=>normalizeEmbeddingVector(v,profile.dimensions).vector);
   await (deps.save||saveChunkVectorBatch)(job,profile,batch,vectors);indexed+=batch.length;await (deps.progress||updateChunkIndexProgress)(job,profile,{total,indexed,skipped});
  }
  const deferred=rows.filter(r=>r.eligible&&classifyResearchChunk(r).role==='research'&&!chunkEmbeddingInput(r,profile)).length;
  await (deps.finish||finishChunkIndex)(job,{profile,total,indexed,skipped,state:!total?'empty':deferred?'partial':'ready',errorCode:deferred?'CHUNK_SOURCES_NOT_INDEXABLE':null});
 }catch(error){await (deps.finish||finishChunkIndex)(job,{profile,total,indexed,skipped,state:'failed',errorCode:error.code||'CHUNK_INDEX_FAILED'});}
 return true;
}
export async function rankProjectChunks(projectId,{queryText,documentIds=null,excludeIds=[],maxResults=24,signal=null}={},deps={}){
 const settings=(deps.settings||chunkDenseSettings)();if(!settings.enabled)throw Object.assign(new Error('Chunk dense disabled'),{code:'CHUNK_DENSE_DISABLED'});
 if(typeof queryText!=='string'||!queryText.trim()||queryText.length>2000||!Number.isInteger(maxResults)||maxResults<1||maxResults>100)throw new Error('Invalid dense query');
 signal?.throwIfAborted();const adapter=deps.adapter||chunkDenseAdapter(settings,10000),model=await adapter.inspectModel({signal}),profile=chunkDenseProfile(settings,model.digest);
 const rows=await (deps.rows||currentProjectChunks)(projectId,{documentIds,excludeIds}),items=eligible(rows,profile),byId=new Map(items.map(i=>[i.row.id,i]));
 const vectors=await (deps.vectors||currentChunkVectors)(rows,profile.hash),usable=vectors.filter(v=>byId.get(v.chunk_id)?.input.hash===v.input_hash);
 if(!usable.length)throw Object.assign(new Error('No current chunk vectors'),{code:'CHUNK_DENSE_NOT_READY'});
 const started=Date.now(),query=profile.queryInstruction?`Instruct: ${profile.queryInstruction}\nQuery:${queryText}`:queryText;
 const embedded=await adapter.embed({inputs:[query],signal});
 if((await adapter.inspectModel({signal})).digest!==model.digest)throw Object.assign(new Error('Embedding model changed'),{code:'CHUNK_DENSE_MODEL_CHANGED'});
 const current=await (deps.rows||currentProjectChunks)(projectId,{documentIds,excludeIds}),currentInputs=new Map(eligible(current,profile).map(i=>[i.row.id,i.input.hash]));
 const candidates=usable.filter(v=>currentInputs.get(v.chunk_id)===v.input_hash).map(v=>({...byId.get(v.chunk_id).row,vector:v.vector}));
 const ranked=rankChunkVectors(candidates,embedded.vectors[0],profile.dimensions,maxResults).map(({vector,...r})=>r);
 return {rows:ranked,trace:{channel:'chunk-dense',backend:'postgresql-array-exact',model:profile.model,modelDigest:model.digest,dimensions:profile.dimensions,inputVersion:profile.version,profileHash:profile.hash,indexed:candidates.length,eligible:currentInputs.size,partial:candidates.length<currentInputs.size,embeddingCalls:1,embeddingTokens:embedded.promptEvalCount||0,durationMs:Date.now()-started}};
}
export async function getChunkDenseStatus(projectId){let settings;try{settings=chunkDenseSettings();}catch{return {enabled:false,state:'unavailable',model:'',dimensions:0,reason:'CHUNK_DENSE_CONFIG_INVALID'};}const row=await chunkIndexState(projectId);const compatible=row?.profile&&chunkDenseProfile(settings,row.profile.modelDigest).hash===row.profile.hash;return {enabled:settings.enabled,model:settings.model,dimensions:settings.dimensions,...row,indexed:compatible?row.indexed:0,state:settings.enabled?(row?.profile&&!compatible?'pending':row?.state||'pending'):'disabled',backend:'postgresql-array-exact'};}
export function startChunkIndexLoop(){let stopped=false,busy=false;const tick=async()=>{if(stopped||busy)return;busy=true;try{for(let i=0;i<8&&!stopped;i++)if(!await runChunkIndexTick())break;}catch(error){console.error('Chunk indexing deferred:',error.code||error.name);}finally{busy=false;}};const timer=setInterval(tick,10000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};}
