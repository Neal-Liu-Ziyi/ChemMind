import {setTimeout as delay} from 'node:timers/promises';

// This is a deadline for one provider request, never for an entire research job.
// Larger inputs and output allowances get more time; cancellation always wins.
export function modelRequestTimeoutMs({context,outputSchema,maxOutputTokens=2000},configured=process.env.AUTO_R_MODEL_REQUEST_TIMEOUT_MS){
 if(configured!=null&&configured!==''){
  const value=Number(configured);
  if(!Number.isSafeInteger(value)||value<1000||value>3600000)throw new Error('AUTO_R_MODEL_REQUEST_TIMEOUT_MS must be between 1000 and 3600000');
  return value;
 }
 const inputTokens=Math.ceil(JSON.stringify({context,outputSchema}).length/3);
 return Math.min(1200000,Math.max(180000,180000+inputTokens*3+maxOutputTokens*100));
}

export const isRejectedProviderCapacity=error=>error?.details?.status===429&&error.details.modelExecutionStarted===false;

export async function withProviderCapacityRetry(work,{signal,onWait=async()=>{},wait=ms=>delay(ms,undefined,signal?{signal}:{}),now=Date.now,maxRetries=5,maxWaitMs=300000}={}){
 let waitDeadline;
 for(let attempt=0;;attempt++){
  signal?.throwIfAborted();
  try{return await work();}
  catch(error){
   // Timeouts and lost connections may have executed remotely. Never replay them.
   if(signal?.aborted||!isRejectedProviderCapacity(error))throw error;
   waitDeadline??=now()+maxWaitMs;
   const retryAfter=Number(error.details.retryAfterMs);
   const waitMs=Math.max(2000*2**attempt,Number.isFinite(retryAfter)?Math.max(0,retryAfter):0);
   if(attempt>=maxRetries||now()+waitMs>waitDeadline){
    error.details={...error.details,retryExhausted:true};
    throw error;
   }
   await onWait({reasonCode:'provider-rate-limit-wait',retryAttempt:attempt+1,retryAfterMs:waitMs});
   await wait(waitMs);
  }
 }
}
