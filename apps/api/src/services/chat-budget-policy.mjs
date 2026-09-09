import crypto from 'node:crypto';

export const DEFAULT_CHAT_BUDGET={perCallTokens:48000,totalTokens:85000,modelCalls:8};
export const CHAT_BUDGET_CEILING={perCallTokens:256000,totalTokens:1000000,modelCalls:40};
export const FRESH_TOKEN_ACCOUNTING='uncached-input-output-v1';
export function validateChatBudget(value,current=DEFAULT_CHAT_BUDGET) {
  const next={};
  for(const key of Object.keys(DEFAULT_CHAT_BUDGET)){
    const number=value?.[key];
    if(!Number.isInteger(number)||number<current[key]||number>CHAT_BUDGET_CEILING[key])throw new Error('Invalid research budget increase');
    next[key]=number;
  }
  if(next.perCallTokens>next.totalTokens||Object.keys(next).every(key=>next[key]===current[key]))throw new Error('Choose a larger research budget');
  if(current.accounting)next.accounting=current.accounting;
  return next;
}
export const isChatBudgetError=error=>['CHAT_BUDGET_REQUIRED','MODEL_CONTEXT_BUDGET_EXCEEDED','MODEL_TOKEN_BUDGET_EXCEEDED','MODEL_OUTPUT_TRUNCATED'].includes(error?.code);
export function tokenUsage(usage={}){
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
  const separateCache=usage.input_tokens_details==null&&(usage.cache_read_input_tokens!=null||usage.cache_creation_input_tokens!=null);
  const input=count(usage.input_tokens)+(separateCache?count(usage.cache_read_input_tokens)+count(usage.cache_creation_input_tokens):0),output=count(usage.output_tokens),reported=separateCache?usage.cache_read_input_tokens:usage.input_tokens_details?.cached_tokens;
  const written=separateCache?usage.cache_creation_input_tokens:usage.input_tokens_details?.cache_write_tokens;
  const writeValid=written==null||Number.isSafeInteger(written)&&written>=0;
  const cacheKnown=writeValid&&Number.isSafeInteger(reported)&&reported>=0&&reported<=input&&(written==null||reported+written<=input);
  const cached=cacheKnown?reported:0;
  return {input,output,cached,cacheKnown,total:input+output,fresh:input-cached+output};
}

export function createChatBudgetRuntime(job) {
  const limits={...DEFAULT_CHAT_BUDGET,...job.budget};
  const snapshot=structuredClone(job.resumeState||{version:2,observations:{},calls:{}});
  const positions=new Map();
  let usedTokens=0,usedCalls=0,usedFreshTokens=0,cachedTokens=0,cacheReportedCalls=0;
  const freshMode=limits.accounting===FRESH_TOKEN_ACCOUNTING;
  const charged=()=>freshMode?usedFreshTokens:usedTokens;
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
    const actual=tokenUsage(error?.details?.usage).total;
    const estimate=Number(error?.details?.estimatedInputTokens||0)+Number(error?.details?.maxOutputTokens||0);
    const requiredCall=Math.max(1,actual,estimate||Math.min(limits.perCallTokens,8000));
    const reserve=snapshot.nextAction==='report'?0:Number(error?.details?.reserveTokens??12000);
    const nextCall=Math.ceil(requiredCall*1.1/1000)*1000;
    const proposed={...limits,perCallTokens:Math.min(CHAT_BUDGET_CEILING.perCallTokens,Math.max(limits.perCallTokens,nextCall)),totalTokens:Math.min(CHAT_BUDGET_CEILING.totalTokens,Math.max(limits.totalTokens,charged()+nextCall+reserve)),modelCalls:Math.min(CHAT_BUDGET_CEILING.modelCalls,Math.max(limits.modelCalls,usedCalls+(snapshot.nextAction==='report'?1:2)))};
    const kind=requiredCall>limits.perCallTokens?'context':usedCalls>=limits.modelCalls?'calls':'usage';
    const request={id:crypto.randomUUID(),reason:error?.code||'CHAT_BUDGET_REQUIRED',kind,nextAction:snapshot.nextAction||null,limits,usedTokens:charged(),rawTokens:usedTokens,cachedTokens:cacheReportedCalls?cachedTokens:null,usedCalls,requiredCallTokens:requiredCall,suggested:proposed,canIncrease:Object.keys(DEFAULT_CHAT_BUDGET).some(key=>proposed[key]>limits[key])&&proposed.perCallTokens>=requiredCall&&proposed.totalTokens>charged()&&proposed.modelCalls>usedCalls};
    return Object.assign(new Error('Research is waiting for a budget decision'),{code:'CHAT_BUDGET_REQUIRED',budgetRequest:request,resumeState:snapshot});
  };
  return {limits,snapshot,memo,pause,
    get replaying(){return replaying;},markLive(){replaying=false;},
    account(result){const u=tokenUsage(result.usage);usedTokens+=u.total;usedFreshTokens+=u.fresh;cachedTokens+=u.cached;cacheReportedCalls+=Number(u.cacheKnown);usedCalls++;},
    get usedTokens(){return usedTokens;},get usedCalls(){return usedCalls;},get chargedTokens(){return charged();},
    get remainingTokens(){return Math.max(0,limits.totalTokens-charged());},
    get accounting(){return {mode:freshMode?FRESH_TOKEN_ACCOUNTING:'all-input-output-v1',rawTokens:usedTokens,chargedTokens:charged(),cachedTokens:cacheReportedCalls?cachedTokens:null,cacheReportedCalls};},
    assertAvailable(){if(charged()>=limits.totalTokens||usedCalls>=limits.modelCalls)throw pause();},
  };
}
