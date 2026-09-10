const pools=new Map();
const limit=value=>Math.max(1,Math.min(16,Number.isInteger(Number(value))?Number(value):4));
export const literatureBatchConcurrency=()=>limit(process.env.AUTO_R_LITERATURE_BATCH_CONCURRENCY||4);
function configuredLimit(key){let overrides={};try{overrides=JSON.parse(process.env.AUTO_R_PROVIDER_CONCURRENCY_LIMITS||'{}');}catch{throw new Error('Invalid provider concurrency configuration');}return limit(overrides[key]??process.env.AUTO_R_CHAT_PROVIDER_CONCURRENCY??4);}
function drain(pool){
  clearTimeout(pool.timer);
  if(!pool.queue.length)return;
  if(pool.cooldown>Date.now()){pool.timer=setTimeout(()=>drain(pool),Math.min(60000,pool.cooldown-Date.now()));return;}
  while(pool.active<pool.limit&&pool.queue.length){const item=pool.queue.shift();item.signal?.removeEventListener('abort',item.abort);if(item.signal?.aborted){item.reject(item.signal.reason);continue;}pool.active++;let released=false;item.resolve(()=>{if(released)return;released=true;pool.active--;drain(pool);});}
}
export function acquireProviderSlot(key,signal){
  if(signal?.aborted)return Promise.reject(signal.reason);
  let pool=pools.get(key);if(!pool){pool={active:0,limit:configuredLimit(key),queue:[],cooldown:0,timer:null};pools.set(key,pool);}
  return new Promise((resolve,reject)=>{const item={resolve,reject,signal,abort:null};item.abort=()=>{pool.queue=pool.queue.filter(i=>i!==item);reject(signal.reason);drain(pool);};signal?.addEventListener('abort',item.abort,{once:true});pool.queue.push(item);drain(pool);});
}
export function noteProviderRateLimit(key,retryAfterMs=2000){const pool=pools.get(key);if(!pool)return;pool.limit=Math.max(1,Math.floor(pool.limit/2));pool.cooldown=Math.max(pool.cooldown,Date.now()+Math.max(0,retryAfterMs));drain(pool);}
export function providerConcurrencySnapshot(key){const pool=pools.get(key);return pool?{active:pool.active,limit:pool.limit,queued:pool.queue.length}:null;}
