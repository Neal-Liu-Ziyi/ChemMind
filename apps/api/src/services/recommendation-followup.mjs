// A follow-up may fill gaps, but cannot rewrite already supported dimensions.
export function followupTargets(assessments=[]){
 return assessments.map(a=>({candidateId:a.candidateId,dimensions:a.dimensions.filter(d=>d.key!=='cost'&&(d.score===null||d.key==='safety'&&d.basis==='rule')).map(d=>d.key)})).filter(a=>a.dimensions.length);
}

export function mergeFollowup(previous,patch,targets){
 const wanted=new Map(targets.map(t=>[t.candidateId,new Set(t.dimensions)]));
 return {assessments:(previous?.assessments||[]).map(old=>{
  const matches=(patch?.assessments||[]).filter(a=>a.candidateId===old.candidateId),next=matches.length===1?matches[0]:null;
  if(!next||!wanted.has(old.candidateId))return old;
  const keys=wanted.get(old.candidateId),dimensions=[...(old.dimensions||[]).filter(d=>!keys.has(d.key))];
  for(const key of keys){const updates=(next.dimensions||[]).filter(d=>d.key===key);dimensions.push(...(updates.length===1?updates:(old.dimensions||[]).filter(d=>d.key===key)));}
  return {...old,dimensions,hardConflict:old.hardConflict===true||next.hardConflict===true,conflictReason:[old.conflictReason,next.hardConflict?next.conflictReason:null].filter(Boolean).join('；'),followupQueries:next.followupQueries||[]};
 }).concat((patch?.assessments||[]).filter(a=>!(previous?.assessments||[]).some(p=>p.candidateId===a.candidateId)))};
}

// Keep operational traces in checkpoints, never send entire provider traces to the model.
export function compactSearchAttempts(attempts=[]){
 return attempts.map(a=>({round:a.round,queries:a.queries,local:a.execution?.local,online:a.execution?.online,errors:(a.errors||[]).slice(0,3).map(e=>String(e).slice(0,160))}));
}
