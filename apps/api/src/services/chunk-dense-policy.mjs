import {literatureDenseHash,normalizeEmbeddingVector} from '@auto-r/agent';
import {classifyResearchChunk} from './literature-retrieval-policy.mjs';
import {compareSourceOrder} from './evidence-context-policy.mjs';
export const CHUNK_DENSE_VERSION='chunk-dense-v1';
export const QUERY_INSTRUCTION='Given a chemistry research question, retrieve relevant scientific passages that answer the question.';
export function chunkDenseSettings(){
 const baseUrl=String(process.env.OLLAMA_EMBEDDING_BASE_URL||'http://127.0.0.1:11434').replace(/\/+$/,'');const url=new URL(baseUrl);
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Object.assign(new Error('Chunk embeddings require literal loopback Ollama'),{code:'CHUNK_DENSE_CONFIG_INVALID'});
 const dimensions=Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS||0),model=String(process.env.OLLAMA_EMBEDDING_MODEL||'').trim();
 const requestedBatch=Number(process.env.CHUNK_EMBEDDING_BATCH_SIZE||8),batchSize=Number.isInteger(requestedBatch)&&requestedBatch>=1&&requestedBatch<=32?requestedBatch:8;
 return {baseUrl,model,dimensions,enabled:process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS==='true'&&!!model&&Number.isInteger(dimensions)&&dimensions>=2&&dimensions<=4096,batchSize,timeoutMs:60000};
}
export function chunkDenseProfile(settings,digest){const profile={version:CHUNK_DENSE_VERSION,model:settings.model,dimensions:settings.dimensions,modelDigest:digest,documentFormat:'title-section-full-text-v1',queryInstruction:settings.model.startsWith('qwen3-embedding')?QUERY_INSTRUCTION:null,maxCharacters:12000};return {...profile,hash:literatureDenseHash(profile)};}
export function chunkEmbeddingInput(row,profile){
 const pages=row.source_objects?.locators||[];
 if(!row.eligible||classifyResearchChunk(row).role!=='research'||!pages.some(p=>Number.isInteger(p.pageNumber)&&p.pageNumber>0)||!row.retrieval_text?.trim())return null;
 const text=[row.title,(row.section_path||[]).join(' > '),row.retrieval_text].filter(Boolean).join('\n');
 if(text.length>profile.maxCharacters)return null;
 return {text,hash:literatureDenseHash({version:CHUNK_DENSE_VERSION,chunkId:row.id,text})};
}
export function rankChunkVectors(rows,query,dimensions,maxResults){
 const q=normalizeEmbeddingVector(query,dimensions).vector;
 return rows.map(row=>{const vector=normalizeEmbeddingVector(row.vector,dimensions).vector;return {...row,denseScore:q.reduce((sum,x,i)=>sum+x*vector[i],0)};}).sort((a,b)=>b.denseScore-a.denseScore||compareSourceOrder(a,b)).slice(0,maxResults).map((r,i)=>({...r,denseRank:i+1,retrievalChannel:'chunk-dense'}));
}
