export const RUNTIME_STAGES_VERSION='runtime-stages-v2';
const iso=value=>value&&Number.isFinite(new Date(value).getTime())?new Date(value).toISOString():null;
const latest=values=>values.map(iso).filter(Boolean).sort().at(-1)||null;
const earliest=values=>values.map(iso).filter(Boolean).sort()[0]||null;
const count=value=>value!==null&&value!==undefined&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
function stage(total,ready,{running=0,recovering=0,queued=0,failed=0,cancelled=0,started=[],updated=[]}={}){
 const status=!total?'empty':running?'running':recovering?'recovering':queued?'queued':failed?'failed':cancelled&&ready<total?'cancelled':ready===total?'completed':ready?'partial':'pending';
 return {status,total,ready,pending:total-ready,running,recovering,queued,failed,cancelled,startedAt:earliest(started),updatedAt:latest(updated),timingComplete:total>0&&updated.length===total&&updated.every(v=>iso(v)!==null)};
}
export function buildRuntimeStages(documents,readingTasks,{now=Date.now()}={}){
 const docs=documents.filter(d=>d.lifecycle_status==='active'),total=docs.length;
 const tasks=readingTasks.map(task=>{
  let state=task.state;if(state==='running'&&task.lease_until&&new Date(task.lease_until).getTime()<=now)state='recovering';
  const start=iso(task.started_at),updated=iso(task.updated_at);
  return {id:task.id,kind:task.kind,state,phase:task.phase||null,attempt:count(task.attempt),startedAt:start,updatedAt:updated,elapsedMs:state==='running'&&start?Math.max(0,now-new Date(start).getTime()):null,sourceUnits:count(task.source_units),tokens:count(task.source_tokens),channels:[...new Set((task.channels||[]).filter(c=>typeof c==='string'))]};
 });
 const active=tasks.filter(t=>['queued','running','recovering','awaiting-budget'].includes(t.state)),sumKnown=key=>active.reduce((n,t)=>n+(t[key]||0),0),complete=key=>active.every(t=>t[key]!==null);
 const extractionState=name=>docs.filter(d=>(d.extraction_state==='running'&&d.extraction_lease_until&&new Date(d.extraction_lease_until).getTime()<=now?'recovering':d.extraction_state)===name).length;
 const readingStatus=active.some(t=>t.state==='running')?'running':active.some(t=>t.state==='recovering')?'recovering':active.some(t=>t.state==='queued')?'queued':active.length?'awaiting-budget':'not-running';
 const cards=docs.filter(d=>d.set_id&&d.card_set_id===d.set_id);
 return {version:RUNTIME_STAGES_VERSION,observedAt:new Date(now).toISOString(),stages:{
  import:stage(total,total,{updated:docs.map(d=>d.imported_at)}),
  parsing:stage(total,docs.filter(d=>d.completed_extraction_id).length,{running:extractionState('running'),recovering:extractionState('recovering'),queued:extractionState('queued'),failed:extractionState('failed'),cancelled:extractionState('cancelled'),started:docs.map(d=>d.extraction_started_at),updated:docs.map(d=>d.extraction_updated_at)}),
  chunking:stage(total,docs.filter(d=>d.set_id).length,{updated:docs.map(d=>d.chunk_created_at)}),
  knowledgeCards:stage(total,cards.length,{updated:docs.map(d=>d.card_set_id===d.set_id?d.card_updated_at:null)}),
  relationshipChecks:{status:cards.length===total&&total?'completed':cards.length?'partial':total?'pending':'empty',documents:cards.length,scope:'Bounded source observations and candidate-entry checks; not scientific relation validation.'},
  vectorIndex:{status:'reported-separately'},
  currentReading:{status:readingStatus,activeTasks:active.length,sourceUnits:complete('sourceUnits')?sumKnown('sourceUnits'):null,tokens:complete('tokens')?sumKnown('tokens'):null,knownSourceUnits:sumKnown('sourceUnits'),knownTokens:sumKnown('tokens'),channels:[...new Set(active.flatMap(t=>t.channels))],startedAt:earliest(active.map(t=>t.startedAt)),updatedAt:latest(active.map(t=>t.updatedAt)),tasks:active,scope:'Saved source text/checkpoints for current tasks, including retained work from prior attempts. Unknown counts are not zero. These are not model-billing tokens.'}
 },scope:'Operational stage visibility only; stage completion does not imply literature completeness or scientific correctness.'};
}
