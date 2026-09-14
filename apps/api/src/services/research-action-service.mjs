import {query} from '../repositories/database.mjs';
import {queueResearchAction,claimResearchAction,finishResearchAction,researchActionAlive,checkpointResearchAction,deferResearchActionForShutdown} from '../repositories/research-action-repository.mjs';
import {getResearchProgress} from '../repositories/research-progress-repository.mjs';
import {currentResearchActionInput,executeLocalResearchAction} from './research-action-policy.mjs';
export async function executeNextResearchAction(deps={}){
 const job=await (deps.claim||claimResearchAction)();if(!job)return false;
 const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(45000),...(deps.signal?[deps.signal]:[])]);
 let checking=false;const timer=job.lease_token||deps.isActive?setInterval(async()=>{if(checking)return;checking=true;try{if(!await(deps.isActive||researchActionAlive)(job))controller.abort(new Error('Research action stopped'));}catch(error){controller.abort(error);}finally{checking=false;}},1000):null;timer?.unref();
 try{
  const progress=await (deps.progress||getResearchProgress)(job.project_id),prepared=currentResearchActionInput(progress);
  if(!prepared||prepared.inputHash!==job.input_hash){await (deps.finish||finishResearchAction)(job,'stale',null,'ACTION_INPUT_CHANGED');return true;}
  const result=await (deps.execute||executeLocalResearchAction)(prepared.input,{signal,agenticState:job.resume_state,onAgenticCheckpoint:deps.checkpoint||(job.lease_token?(snapshot=>checkpointResearchAction(job,snapshot)):undefined)});signal.throwIfAborted();
  const latest=await (deps.progress||getResearchProgress)(job.project_id),current=currentResearchActionInput(latest);
  await (deps.finish||finishResearchAction)(job,current?.inputHash===job.input_hash?'completed':'stale',current?.inputHash===job.input_hash?result:null,current?.inputHash===job.input_hash?null:'ACTION_INPUT_CHANGED');
 }catch(error){if(deps.signal?.aborted)await(deps.defer||deferResearchActionForShutdown)(job);else await (deps.finish||finishResearchAction)(job,'failed',null,error.code||'LOCAL_CHECK_FAILED');}finally{clearInterval(timer);}
 return true;
}
export function startResearchActionLoop(){let stopped=false,busy=false,cursor='',activeTick=Promise.resolve();const controller=new AbortController();
 const runTick=async()=>{if(stopped||busy)return;busy=true;try{
  const projects=(await query("SELECT id FROM projects WHERE status='active' AND mode<>'public-sandbox' AND id>$1 ORDER BY id LIMIT 4",[cursor])).rows;if(!projects.length)cursor='';
  for(const p of projects){if(stopped)break;cursor=p.id;await queueResearchAction(p.id,{},true).catch(e=>console.error('Research action queue deferred:',e.code||e.name));}
  for(let i=0;i<4&&!stopped;i++)if(!await executeNextResearchAction({signal:controller.signal}))break;
 }catch(error){console.error('Research action processing deferred:',error.code||error.name);}finally{busy=false;}};
 const tick=()=>{if(!stopped&&!busy)activeTick=runTick();};
 const timer=setInterval(tick,5000);timer.unref();tick();return()=>{stopped=true;clearInterval(timer);controller.abort();return activeTick;};
}
