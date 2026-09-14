import crypto from 'node:crypto';
import {researchProposalSources} from './research-proposal-repository.mjs';
import {readChatFile} from '../services/research-chat-files-service.mjs';
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function experienceLiteratureSource(projectId,ref){
 if(ref.kind!=='full-text')return null;
 let location;try{location=new URL(ref.url||'', 'http://local.invalid');}catch{return null;}
 const match=location.pathname.match(/^\/api\/projects\/([^/]+)\/literature\/([^/]+)\/file$/);
 let urlProject,urlDocument;try{urlProject=match&&decodeURIComponent(match[1]);urlDocument=match&&decodeURIComponent(match[2]);}catch{return null;}
 if(match&&(urlProject!==projectId||ref.documentId&&ref.documentId!==urlDocument))return null;
 const documentId=ref.documentId||urlDocument,pages=ref.pages?.length?ref.pages:ref.pageNumber?[ref.pageNumber]:[];
 if(!documentId||!pages.length||pages.length>20||!pages.every(p=>Number.isInteger(p)&&p>0)||typeof ref.quote!=='string'||!ref.quote.trim())return null;
 return {sourceId:ref.id,kind:'full-text',documentId,pages,quote:ref.quote,title:ref.title||'',chunkId:ref.chunkId||undefined,setId:ref.setId||undefined,extractionSource:ref.extractionSource||undefined,ocrRunId:ref.ocrRunId||undefined,ocrDecisionId:ref.ocrDecisionId||undefined,documentSha256:ref.documentSha256||undefined};
}
export async function checkProgramExperienceSources(client,experience,cache=new Map()){
 const checks=[],refs=experience.sourceRefs||[],p=experience.originProjectId;
 for(const ref of refs){
  if(ref.kind==='full-text'){
   const source=experienceLiteratureSource(p,ref);let proof=null;
   if(source){const key=`experience-quote:${p}:${hash(source)}`;if(!cache.has(key))cache.set(key,researchProposalSources(client,p,'memory-source',{hypotheses:[{evidence:[source]}]},{cache}));proof=await cache.get(key);}
   const fingerprint=proof?.[0]?.sourceFingerprint||null,available=!!fingerprint&&(!ref.memorySourceFingerprint||ref.memorySourceFingerprint===fingerprint);
   checks.push({id:ref.id,available,reason:!source?'literature-identity-incomplete':!fingerprint?'literature-source-unavailable':!available?'literature-version-changed':'literature-source-current',fingerprint,verification:ref.memorySourceFingerprint?'version-bound':'current-quote-only'});
  }else if(ref.kind==='file'){
   const file=(await client.query('SELECT id,content_hash,archived FROM research_chat_files WHERE project_id=$1 AND id=$2',[p,ref.id])).rows[0];
   let available=!!file&&!file.archived;
   if(available){try{const key=`experience-file:${p}:${ref.id}`;if(!cache.has(key))cache.set(key,readChatFile(p,ref.id).then(f=>crypto.createHash('sha256').update(f.contents).digest('hex')));available=await cache.get(key)===file.content_hash;}catch(error){if(error.code&&!['ENOENT','EACCES','EPERM','ENOTDIR'].includes(error.code))throw error;available=false;}}
   checks.push({id:ref.id,available,reason:available?'original-file-current':'original-file-unavailable',fingerprint:file?hash([file.id,file.content_hash,available]):null,verification:'original-file-hash'});
  }else if(['user','researcher-correction'].includes(ref.kind))checks.push({id:ref.id,available:true,reason:'researcher-confirmed-note',fingerprint:hash(ref),verification:'recorded-confirmation-only'});
  else checks.push({id:ref.id,available:false,reason:'unsupported-experience-source',fingerprint:null,verification:'unverified'});
 }
 const available=refs.length>0&&checks.every(c=>c.available)&&(experience.evidenceType!=='literature'||refs.some(r=>r.kind==='full-text'));
 return {available,checks,fingerprint:hash([experience.id||null,experience.version||null,experience.originProjectId,experience.summary,experience.applicability,experience.nonApplicability,experience.counterexamples,experience.evidenceType,checks.map(c=>[c.id,c.available,c.fingerprint])]),authority:'source availability and quote binding only; applicability and scientific transfer remain unverified'};
}
