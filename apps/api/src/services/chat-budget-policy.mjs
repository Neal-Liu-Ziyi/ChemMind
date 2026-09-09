import crypto from 'node:crypto';

export const DEFAULT_CHAT_BUDGET={perCallTokens:48000,totalTokens:85000,modelCalls:8};
export const CHAT_BUDGET_CEILING={perCallTokens:256000,totalTokens:1000000,modelCalls:40};
export function validateChatBudget(value,current=DEFAULT_CHAT_BUDGET) {
  const next={};
  for(const key of Object.keys(DEFAULT_CHAT_BUDGET)){
    const number=value?.[key];
    if(!Number.isInteger(number)||number<current[key]||number>CHAT_BUDGET_CEILING[key])throw new Error('Invalid research budget increase');
    next[key]=number;
  }
  if(next.perCallTokens>next.totalTokens||Object.keys(next).every(key=>next[key]===current[key]))throw new Error('Choose a larger research budget');
  return next;
}
export const isChatBudgetError=error=>['CHAT_BUDGET_REQUIRED','MODEL_CONTEXT_BUDGET_EXCEEDED','MODEL_TOKEN_BUDGET_EXCEEDED','MODEL_OUTPUT_TRUNCATED'].includes(error?.code);

export function createChatBudgetRuntime(job) {
  const limits={...DEFAULT_CHAT_BUDGET,...job.budget};
  const snapshot=structuredClone(job.resumeState||{version:2,observations:{},calls:{}});
  const positions=new Map();
  let usedTokens=0,usedCalls=0;
  let replaying=!!job.resumeState;
  const memo=async(label,work)=>{
    const position=positions.get(label)||0;positions.set(label,position+1);
    const key=`${label}:${position}`;
    const stored=snapshot.observations[key];
    if(stored){if(stored.error)throw Object.assign(new Error(stored.error.message),stored.error);return structuredClone(stored.value);}
    replaying=false;
    try {const value=await work();snapshot.observations[key]={value:structuredClone(value)};return value;}
    catch(error){if(!isChatBudgetError(error)&&error.name!=='AbortError')snapshot.observations[key]={error:{message:String(error.message).slice(0,600),code:error.code,details:error.details}};throw error;}
  };
  const pause=(error)=>{
    const actual=Number(error?.details?.usage?.input_tokens||0)+Number(error?.details?.usage?.output_tokens||0);
    const estimate=Number(error?.details?.estimatedInputTokens||0)+Number(error?.details?.maxOutputTokens||0);
    const requiredCall=Math.max(1,actual,estimate||Math.min(limits.perCallTokens,8000));
    const reserve=snapshot.nextAction==='report'?0:Number(error?.details?.reserveTokens??12000);
    const nextCall=Math.ceil(requiredCall*1.1/1000)*1000;
    const proposed={perCallTokens:Math.min(CHAT_BUDGET_CEILING.perCallTokens,Math.max(limits.perCallTokens,nextCall)),totalTokens:Math.min(CHAT_BUDGET_CEILING.totalTokens,Math.max(limits.totalTokens,usedTokens+nextCall+reserve)),modelCalls:Math.min(CHAT_BUDGET_CEILING.modelCalls,Math.max(limits.modelCalls,usedCalls+(snapshot.nextAction==='report'?1:2)))};
    const request={id:crypto.randomUUID(),reason:error?.code||'CHAT_BUDGET_REQUIRED',nextAction:snapshot.nextAction||null,limits,usedTokens,usedCalls,requiredCallTokens:requiredCall,suggested:proposed,canIncrease:Object.keys(proposed).some(key=>proposed[key]>limits[key])&&proposed.perCallTokens>=requiredCall&&proposed.totalTokens>usedTokens&&proposed.modelCalls>usedCalls};
    const stopped=Object.assign(new Error('Research is waiting for a budget increase'),{code:'CHAT_BUDGET_REQUIRED',budgetRequest:request,resumeState:snapshot});
    return stopped;
  };
  return {limits,snapshot,memo,pause,
    get replaying(){return replaying;},markLive(){replaying=false;},
    account(result){usedTokens+=Number(result.usage?.input_tokens||0)+Number(result.usage?.output_tokens||0);usedCalls++;},
    get usedTokens(){return usedTokens;},get usedCalls(){return usedCalls;},
    assertAvailable(){if(usedTokens>=limits.totalTokens||usedCalls>=limits.modelCalls)throw pause();},
  };
}
