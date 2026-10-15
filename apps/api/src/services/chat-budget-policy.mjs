import crypto from 'node:crypto';

export const DEFAULT_CHAT_BUDGET={perCallTokens:48000,totalTokens:85000,modelCalls:8};
export const CHAT_BUDGET_CEILING={perCallTokens:256000,totalTokens:1000000,modelCalls:40};
export const FRESH_TOKEN_ACCOUNTING='uncached-input-output-v1';
// Allocate the task allowance up front instead of interrupting research for
// small incremental increases. Legacy jobs and explicit cycle limits stay intact.
export const AUTOMATIC_CHAT_BUDGET={perCallTokens:144000,totalTokens:CHAT_BUDGET_CEILING.totalTokens,modelCalls:CHAT_BUDGET_CEILING.modelCalls,accounting:FRESH_TOKEN_ACCOUNTING};
// Only a workload boundary can be renewed. A larger allowance does not repair
// an oversized context, truncated output, or an unconfirmed provider request.
export function renewableChatBudget(current,request) {
  if(!request||current?.cycleId||!['CHAT_BUDGET_REQUIRED','CHAT_REPORT_RESERVE_REQUIRED','MODEL_TOKEN_BUDGET_EXCEEDED'].includes(request.reason))return null;
  const limits={...DEFAULT_CHAT_BUDGET,...current};
  if(request.kind==='context'||request.requiredCallTokens>limits.perCallTokens||request.uncertainTokens>0)return null;
  const totalTokens=Math.max(limits.totalTokens,request.usedTokens||0)+AUTOMATIC_CHAT_BUDGET.totalTokens;
  const modelCalls=Math.max(limits.modelCalls,request.usedCalls||0)+AUTOMATIC_CHAT_BUDGET.modelCalls;
  if(!Number.isSafeInteger(totalTokens)||!Number.isSafeInteger(modelCalls))return null;
  return {...limits,totalTokens,modelCalls,continueAutomatically:true};
}
export function validateChatBudget(value,current=DEFAULT_CHAT_BUDGET) {
  const next={};
  for(const key of Object.keys(DEFAULT_CHAT_BUDGET)){
    const number=value?.[key];
    const ceiling=current.continueAutomatically&&key!=='perCallTokens'?Math.max(current[key],CHAT_BUDGET_CEILING[key]):CHAT_BUDGET_CEILING[key];
    if(!Number.isSafeInteger(number)||number<current[key]||number>ceiling)throw new Error('Invalid research budget increase');
    next[key]=number;
  }
  if(next.perCallTokens>next.totalTokens||Object.keys(next).every(key=>next[key]===current[key]))throw new Error('Choose a larger research budget');
  if(current.accounting)next.accounting=current.accounting;
  if(current.continueAutomatically)next.continueAutomatically=true;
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
  const reservations=new Map();
  const reservedTokens=()=>[...reservations.values()].reduce((sum,n)=>sum+n,0);
  let usedTokens=0,usedCalls=0,usedFreshTokens=0,cachedTokens=0,cacheReportedCalls=0;
  for(const call of snapshot.supersededCalls||[]){const u=tokenUsage(call.usage);usedTokens+=u.total;usedFreshTokens+=u.fresh;cachedTokens+=u.cached;cacheReportedCalls+=Number(u.cacheKnown);usedCalls++;}
  const freshMode=limits.accounting===FRESH_TOKEN_ACCOUNTING;
  const uncertainTokens=()=>Object.values(snapshot.uncertainReservations||{}).reduce((sum,n)=>sum+Number(n||0),0);
  const uncertainCalls=()=>Object.keys(snapshot.uncertainReservations||{}).length;
  const charged=()=>(freshMode?usedFreshTokens:usedTokens)+uncertainTokens();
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
    const observedCalls=usedCalls+uncertainCalls();
    const actual=tokenUsage(error?.details?.usage).total;
    const estimate=Number(error?.details?.estimatedInputTokens||0)+Number(error?.details?.maxOutputTokens||0);
    const requiredCall=Math.max(1,actual,estimate||Math.min(limits.perCallTokens,8000));
    const reserve=snapshot.nextAction==='report'?0:Number(error?.details?.reserveTokens??12000);
    const nextCall=Math.ceil(requiredCall*1.1/1000)*1000;
    const proposed={...limits,perCallTokens:Math.min(CHAT_BUDGET_CEILING.perCallTokens,Math.max(limits.perCallTokens,nextCall)),totalTokens:Math.max(limits.totalTokens,Math.min(CHAT_BUDGET_CEILING.totalTokens,charged()+nextCall+reserve)),modelCalls:Math.max(limits.modelCalls,Math.min(CHAT_BUDGET_CEILING.modelCalls,observedCalls+(snapshot.nextAction==='report'?1:2)))};
    const kind=requiredCall>limits.perCallTokens?'context':observedCalls>=limits.modelCalls?'calls':'usage';
    const request={id:crypto.randomUUID(),reason:error?.code||'CHAT_BUDGET_REQUIRED',kind,nextAction:snapshot.nextAction||null,limits,usedTokens:charged(),rawTokens:usedTokens,uncertainTokens:uncertainTokens(),cachedTokens:cacheReportedCalls?cachedTokens:null,usedCalls:observedCalls,requiredCallTokens:requiredCall,suggested:proposed,canIncrease:Object.keys(DEFAULT_CHAT_BUDGET).some(key=>proposed[key]>limits[key])&&proposed.perCallTokens>=requiredCall&&proposed.totalTokens>charged()&&proposed.modelCalls>observedCalls};
    return Object.assign(new Error('Research is waiting for a budget decision'),{code:'CHAT_BUDGET_REQUIRED',budgetRequest:request,resumeState:snapshot});
  };
  return {limits,snapshot,memo,pause,
    get replaying(){return replaying;},markLive(){replaying=false;},
    account(result){const u=tokenUsage(result.usage);usedTokens+=u.total;usedFreshTokens+=u.fresh;cachedTokens+=u.cached;cacheReportedCalls+=Number(u.cacheKnown);usedCalls++;},
    get usedTokens(){return usedTokens;},get usedCalls(){return usedCalls+uncertainCalls();},get chargedTokens(){return charged();},
    get remainingTokens(){return Math.max(0,limits.totalTokens-charged());},
    get availableTokens(){return Math.max(0,limits.totalTokens-charged()-reservedTokens());},
    get reservedCalls(){return reservations.size;},
    reserve(key,tokens,{keepTokens=0,keepCalls=0}={}){
      if(reservations.has(key))throw new Error('This model call already has a reservation');
      if(!Number.isSafeInteger(tokens)||tokens<1)throw new Error('Invalid token reservation');
      if(charged()+reservedTokens()+tokens+keepTokens>limits.totalTokens||usedCalls+uncertainCalls()+reservations.size+1+keepCalls>limits.modelCalls)return false;
      reservations.set(key,tokens);return true;
    },
    release(key){reservations.delete(key);},
    markUncertain(key,tokens){snapshot.uncertainReservations||={};snapshot.uncertainReservations[key]=tokens;},
    get accounting(){return {mode:freshMode?FRESH_TOKEN_ACCOUNTING:'all-input-output-v1',rawTokens:usedTokens,chargedTokens:charged(),cachedTokens:cacheReportedCalls?cachedTokens:null,cacheReportedCalls,uncertainTokens:uncertainTokens()};},
    assertAvailable(){if(charged()>=limits.totalTokens||usedCalls+uncertainCalls()>=limits.modelCalls)throw pause();},
  };
}
