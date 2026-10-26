import {quantity,money,CURRENCIES} from './procurement-policy.mjs';
import {validCas} from './procurement-extraction.mjs';
import {priorityHash} from './recommendation-policy.mjs';
const text=v=>String(v||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'');
export const median=values=>{const v=[...values].sort((a,b)=>a-b),i=Math.floor(v.length/2);return v.length?(v.length%2?v[i]:(v[i-1]+v[i])/2):null;};
export function compareSupplierOffers(rows,settings={},candidate={}){
 const groups=new Map(),excluded=[];
 for(const [index,q] of rows.entries()){
  let reason='';
  if(!validCas(q.cas)||candidate.cas&&candidate.cas!==q.cas)reason='CAS 缺失、无效或不匹配';
  else if(!q.supplier||!q.form||!q.purity)reason='供应商、形态或纯度待核对';
  else if(!CURRENCIES.includes(q.currency))reason='币种待核对';
  else if(q.price===null||q.price===''||!Number.isFinite(Number(q.price))||Number(q.price)<=0)reason='缺少明确的正数包装价格';
  else if((q.concentration||/solution|溶液/i.test(q.form))&&!candidate.concentration)reason='标准溶液／浓度规格未指定';
  else if(['form','purity','concentration'].some(k=>candidate[k]&&text(candidate[k])!==text(q[k])))reason='与所需规格不符';
  if(reason){excluded.push({index,reason});continue;}
  try{
   const pack=quantity(q.amount,q.unit);if(!pack.value)throw new Error('包装量无效');
   const converted=money(Number(q.price),q.currency,settings.currency||q.currency,settings.fx||[]);if(!converted)throw new Error('缺少对应汇率');
   const key=JSON.stringify([q.cas,text(q.form),text(q.purity),text(q.concentration),pack.kind,converted.to]);
   if(!groups.has(key))groups.set(key,{id:priorityHash(key),cas:q.cas,form:q.form,purity:q.purity,concentration:q.concentration||'',currency:converted.to,unit:{mass:'g',volume:'mL',amount:'mmol'}[pack.kind],offers:[]});
   groups.get(key).offers.push({index,supplier:q.supplier,pack:pack.value,unitPrice:converted.value/pack.value,url:q.url||'',fx:converted});
  }catch(e){excluded.push({index,reason:e.message});}
 }
 const result=[];
 for(const g of groups.values()){
  // One packaging choice per supplier avoids giving a single vendor disproportionate influence.
  let required=null;try{if(candidate.amount){const v=quantity(candidate.amount,candidate.unit);if({mass:'g',volume:'mL',amount:'mmol'}[v.kind]===g.unit)required=v.value;}}catch{}
  const suppliers=new Map();for(const o of [...g.offers].sort((a,b)=>required?Math.abs(a.pack-required)-Math.abs(b.pack-required)||a.index-b.index:a.pack-b.pack||a.index-b.index))if(!suppliers.has(text(o.supplier)))suppliers.set(text(o.supplier),o);
  const pool=[...suppliers.values()].sort((a,b)=>a.supplier.localeCompare(b.supplier)),selected=pool.length<=5?pool:Array.from({length:5},(_,i)=>pool[Math.round(i*(pool.length-1)/4)]);
  result.push({...g,offers:undefined,selected,availableSuppliers:pool.length,count:selected.length,median:median(selected.map(o=>o.unitPrice)),min:Math.min(...selected.map(o=>o.unitPrice)),max:Math.max(...selected.map(o=>o.unitPrice)),limited:selected.length<3,note:'同 CAS、同规格分组；每供应商一个包装，优先接近计划用量，无用量时取最小包装；超过五家时按供应商名称排序均匀取样，不按低价挑选。未确认配送、税运费及可采购性。'});
 }
 return {groups:result,excluded,method:'comparable-supplier-median-v1',targetCount:'3–5',observedAt:new Date().toISOString()};
}
