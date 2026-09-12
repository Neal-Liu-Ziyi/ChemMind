import {scientificGraphHash} from './scientific-graph-policy.mjs';
export const molecularCandidateHash=(row,index)=>scientificGraphHash([row.id,row.chunk_set_id,row.asset_hash,row.profile,index,row.result.molecules[index]]);
export function reviewedMolecularCandidates(row,reviews=[]){
 return row.result.molecules.map((m,index)=>{
  const sourceHash=molecularCandidateHash(row,index),history=reviews.filter(r=>r.image_task_id===row.id&&r.candidate_index===index&&r.source_hash===sourceHash).sort((a,b)=>a.version-b.version);
  let result={...m,sourceHash,candidateIndex:index,reviewVersion:0,excluded:false,originalRaw:m.raw};
  for(const r of history){result={...result,reviewVersion:r.version,reviewReason:r.reason};if(r.action==='correct')result={...result,canonicalSmiles:r.payload.canonicalSmiles,svg:r.payload.svg,status:'parsed-candidate',reviewStatus:'researcher-corrected-unverified'};else result.excluded=r.action==='exclude';}
  return {...result,reviewHistory:history.map(r=>({version:r.version,action:r.action,reason:r.reason,createdAt:r.created_at})),validationScope:'Image-derived or user-corrected candidate; image identity, stereochemistry and reaction assignment remain unverified'};
 });
}
