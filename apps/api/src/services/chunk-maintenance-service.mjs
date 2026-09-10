import {query} from '../repositories/database.mjs';
import {prepareLiteratureChunks} from '../repositories/literature-chunk-repository.mjs';
import {FIGURE_TEXT_POLICY} from './figure-text-policy.mjs';

export async function outdatedChunkExtractions(excludeIds=[]){
 return (await query(`SELECT d.id AS document_id,e.id AS extraction_id,p.id AS project_id
 FROM literature_documents d
 JOIN LATERAL (SELECT p.id FROM project_literature_links l JOIN projects p ON p.id=l.project_id
   JOIN research_programs g ON g.id=p.program_id
   WHERE l.document_id=d.id AND p.program_id=d.program_id AND p.status='active'
   AND g.status='active' AND p.mode<>'public-sandbox' ORDER BY p.id LIMIT 1) p ON TRUE
 JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256
   AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1) e ON TRUE
 JOIN LATERAL (SELECT profile FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE
 WHERE d.lifecycle_status='active' AND s.profile->>'visualTextPolicy' IS DISTINCT FROM $1
 AND NOT(e.id=ANY($2::text[])) ORDER BY e.id LIMIT 8`,[FIGURE_TEXT_POLICY,excludeIds])).rows;
}
export async function runChunkMaintenanceTick(deps={}){
 const failures=deps.failures||new Map(),now=Date.now();
 for(const [id,until] of failures)if(until<=now)failures.delete(id);
 const rows=await (deps.find||outdatedChunkExtractions)([...failures.keys()]);
 const results=[];
 for(const row of rows){
  if(deps.stopped?.())break;
  try{
   const result=await (deps.prepare||prepareLiteratureChunks)(row.project_id,row.document_id,row.extraction_id);
   results.push({documentId:row.document_id,state:'updated',...result});
  }catch(error){
   failures.set(row.extraction_id,Date.now()+60000);
   results.push({documentId:row.document_id,state:'deferred',reason:error.code||error.name});
  }
 }
 return results;
}
export function startChunkMaintenanceLoop(){
 let stopped=false,busy=false;const failures=new Map();
 const tick=async()=>{if(stopped||busy)return;busy=true;try{await runChunkMaintenanceTick({failures,stopped:()=>stopped});}catch(error){console.error('Chunk maintenance deferred:',error.code||error.name);}finally{busy=false;}};
 const timer=setInterval(tick,10000);timer.unref();void tick();
 return()=>{stopped=true;clearInterval(timer);};
}
