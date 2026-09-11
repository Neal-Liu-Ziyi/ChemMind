import crypto from 'node:crypto';
import {scanForSensitiveData} from '@auto-r/agent';
export const RESEARCH_PROGRESS_CONTRACT='research-progress-v1';
export const progressHash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=(value,keys,name)=>{if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(k=>!keys.includes(k)))throw new Error(`Invalid ${name}`);return value;};
const text=(value,name,max=2000,required=false)=>{if(typeof value!=='string'||value.length>max||required&&!value.trim())throw new Error(`Invalid ${name}`);return value.trim();};
const choice=(value,values,name)=>{if(!values.includes(value))throw new Error(`Invalid ${name}`);return value;};
const list=(value,name,max)=>{if(!Array.isArray(value)||value.length>max)throw new Error(`Invalid ${name}`);return value;};
export function emptyResearchProgress(){return {stageQuestion:'',status:'planning',baseline:{description:'',basis:'unknown',sourceIds:[]},questions:[],hypotheses:[],nextAction:null,decisionNote:''};}
export function researchProgressSourceIds(state){return [...new Set([state?.baseline,...(Array.isArray(state?.questions)?state.questions:[]),...(Array.isArray(state?.hypotheses)?state.hypotheses:[]),state?.nextAction].flatMap(item=>Array.isArray(item?.sourceIds)?item.sourceIds:[]).filter(id=>typeof id==='string'))];}
export function validateResearchProgress(input,sourceOptions){
  object(input,['stageQuestion','status','baseline','questions','hypotheses','nextAction','decisionNote'],'research progress');
  const allowed=new Map(sourceOptions.map(s=>[s.id,s])),ids=new Set();
  const id=value=>{text(value,'item ID',100,true);if(!/^[a-zA-Z0-9_-]+$/.test(value)||ids.has(value))throw new Error('Duplicate or invalid research item ID');ids.add(value);return value;};
  const refs=value=>[...new Set(list(value,'source references',20).map(ref=>{if(typeof ref!=='string'||!allowed.has(ref))throw new Error('A source is unavailable in this project');return ref;}))];
  const baseline=object(input.baseline,['description','basis','sourceIds'],'baseline');
  const b={description:text(baseline.description,'baseline'),basis:choice(baseline.basis,['unknown','literature','observed','simulated'],'baseline basis'),sourceIds:refs(baseline.sourceIds)};
  if(b.basis==='observed'&&!b.sourceIds.some(key=>allowed.get(key).basis==='observed'))throw new Error('An observed baseline requires an existing observed evidence or experiment result');
  if(b.basis==='literature'&&!b.sourceIds.some(key=>allowed.get(key).basis==='literature'))throw new Error('A literature baseline requires a literature source');
  const questions=list(input.questions,'questions',20).map(q=>{object(q,['id','text','status','priority','resolution','sourceIds'],'research question');const next={id:id(q.id),text:text(q.text,'question',1200,true),status:choice(q.status,['open','resolved','paused'],'question status'),priority:choice(q.priority,['high','normal','low'],'question priority'),resolution:text(q.resolution,'resolution'),sourceIds:refs(q.sourceIds)};if(next.status==='resolved'&&(!next.resolution||!next.sourceIds.length))throw new Error('Resolving a question requires a rationale and linked evidence');if(next.status==='paused'&&!next.resolution)throw new Error('Pausing a question requires a reason');return next;});
  const hypotheses=list(input.hypotheses,'working hypotheses',12).map(h=>{object(h,['id','statement','status','prediction','sourceIds','questionIds'],'working hypothesis');return {id:id(h.id),statement:text(h.statement,'hypothesis statement',1500,true),status:choice(h.status,['draft','active','challenged','retired'],'hypothesis status'),prediction:text(h.prediction,'discriminating prediction'),sourceIds:refs(h.sourceIds),questionIds:list(h.questionIds,'hypothesis questions',10).map(q=>{if(!questions.some(v=>v.id===q))throw new Error('Unknown hypothesis question');return q;})};});
  let nextAction=null;
  if(input.nextAction){const a=object(input.nextAction,['id','kind','status','questionIds','rationale','requiredInputs','decisionRule','sourceIds'],'next action');nextAction={id:id(a.id),kind:choice(a.kind,['read-source','analyze-data','measurement-check','compute','propose-experiment','ask-researcher','wait','stop'],'action kind'),status:choice(a.status,['proposed','ready','awaiting-input','blocked'],'action status'),questionIds:list(a.questionIds,'action questions',10).map(q=>{if(!questions.some(v=>v.id===q&&v.status==='open'))throw new Error('Next action must target an open question');return q;}),rationale:text(a.rationale,'action rationale',2000,true),requiredInputs:text(a.requiredInputs,'required inputs'),decisionRule:text(a.decisionRule,'decision rule'),sourceIds:refs(a.sourceIds)};if(!nextAction.questionIds.length)throw new Error('Next action needs a target question');if(nextAction.status==='ready'&&(!nextAction.requiredInputs||!nextAction.decisionRule))throw new Error('A ready action needs inputs and decision criteria');}
  const state={stageQuestion:text(input.stageQuestion,'stage question',2000,true),status:choice(input.status,['planning','ready','awaiting-data','awaiting-decision','blocked','stopped'],'research status'),baseline:b,questions,hypotheses,nextAction,decisionNote:text(input.decisionNote,'decision note',3000)};
  if(state.status==='ready'&&nextAction?.status!=='ready')throw new Error('Research can be ready only with a ready proposed action');
  if(['blocked','stopped'].includes(state.status)&&!state.decisionNote)throw new Error('A blocked or stopped state requires a reason');
  if(researchProgressSourceIds(state).length>100)throw new Error('Too many linked research sources');
  if(!scanForSensitiveData(state).safe)throw new Error('Remove credentials from research state');
  return state;
}
export function presentResearchProgress(row,context){
  const state=row?.state||emptyResearchProgress();
  const refs=[...state.baseline.sourceIds,...state.questions.flatMap(q=>q.sourceIds),...state.hypotheses.flatMap(h=>h.sourceIds),...(state.nextAction?.sourceIds||[])];
  const unavailableSourceIds=[...new Set(refs.filter(id=>!context.sourceOptions.some(s=>s.id===id)))];
  const stale=!!row&&(row.context_hash!==context.contextHash||unavailableSourceIds.length>0);
  return {projectId:context.project.id,version:row?.version||0,contractVersion:RESEARCH_PROGRESS_CONTRACT,state,context,automation:{enabled:true,...row?.automation},actor:row?.actor||null,requiresReview:stale,effectiveStatus:stale?'needs-review':state.status,unavailableSourceIds,changeReason:row?.change_reason||null,updatedAt:row?.created_at||null,executionBoundary:'planning-only; does not execute experiments or publish scientific records'};
}
export function researchProgressPlanningContext(progress){
  if(!progress?.version)return null;
  const s=progress.state,clip=(value,max)=>({text:String(value||'').slice(0,max),truncated:String(value||'').length>max});
  const automatic=progress.automation?.proposal?.nextAction;
  const completedSourceChecks=(progress.context?.actionResults||[]).filter(a=>a.result?.sourceContextHash===progress.context.contextHash).slice(0,3).map(a=>({actionId:a.id,summary:clip(a.result.summary,500),gaps:a.result.gaps.slice(0,8).map(g=>({detail:clip(g.detail,200),sourceIds:g.sourceIds})),sourceIds:a.result.checks.map(c=>c.sourceId),authority:'completed local source-field check; not a scientific conclusion or experimental observation'}));
  const automaticNextAction=automatic?{kind:automatic.kind,status:automatic.status,rationale:clip(automatic.rationale,400),sourceIds:automatic.sourceIds,authority:'source-availability proposal; manual corrections take precedence; not an executed action'}:null;
  return {version:progress.version,briefHash:progress.context?.brief?progressHash(progress.context.brief):null,status:progress.effectiveStatus,requiresReview:progress.requiresReview,automaticNextAction,completedSourceChecks,authority:'planning-state only; hypotheses are unverified; pending actions are not executed results',stageQuestion:s.stageQuestion,baseline:{basis:s.baseline.basis,...clip(s.baseline.description,600),sourceIds:s.baseline.sourceIds},questions:s.questions.filter(q=>q.status==='open').slice(0,6).map(q=>({id:q.id,...clip(q.text,240),priority:q.priority})),workingHypotheses:s.hypotheses.filter(h=>h.status!=='retired').slice(0,4).map(h=>({id:h.id,status:h.status,...clip(h.statement,300),sourceIds:h.sourceIds})),nextAction:s.nextAction?{kind:s.nextAction.kind,status:s.nextAction.status,questionIds:s.nextAction.questionIds,rationale:clip(s.nextAction.rationale,400),requiredInputs:clip(s.nextAction.requiredInputs,400),decisionRule:clip(s.nextAction.decisionRule,400)}:null};
}
