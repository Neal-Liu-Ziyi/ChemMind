import {encodeMolecule} from '@auto-r/chemistry';
import {deriveSchemeRequirements,quantity,specificationMatches,money,normalizeQuote} from './procurement-policy.mjs';
import {compareSupplierOffers,median} from './procurement-comparison.mjs';
import {normalizeProcurementRequirements} from './procurement-identity.mjs';

export async function prepareCostRequirements(input){
 const rows=normalizeProcurementRequirements(structuredClone(input.requirements?.length?input.requirements:deriveSchemeRequirements(input,input.quotes||[]))),quotes=input.quotes||[];
 for(const row of rows){
  const matches=quotes.filter(q=>q.status==='confirmed'&&(row.cas&&q.cas===row.cas||row.smiles&&q.smiles===row.smiles||!row.cas&&!row.smiles&&row.name?.trim().toLowerCase()===q.name?.trim().toLowerCase()));
  const variants=new Set(matches.map(q=>JSON.stringify([q.cas,q.smiles,q.form,q.purity,q.concentration])));
  if(variants.size===1){const q=matches[0];if(!row.form&&!row.purity){Object.assign(row,{cas:row.cas||q.cas,smiles:row.smiles||q.smiles,form:q.form,purity:q.purity,concentration:q.concentration});row.source={...row.source,matchedQuote:q.id,specificationAssumption:'采用唯一已确认报价规格；请核对是否为计划所需规格。'};}}
  if(!row.amount||!row.smiles||row.concentration)continue;
  const eligible=quotes.filter(q=>q.status==='confirmed'&&specificationMatches(row,q));
  if(!eligible.length)continue;
  const from=quantity(row.amount,row.unit),targetKinds=new Set(eligible.map(q=>quantity(q.amount,q.unit).kind));
  if(targetKinds.has(from.kind)||from.kind!=='amount'||!targetKinds.has('mass'))continue;
  // Molecular weight is computed from the exact saved structure; density is never guessed.
  const mol=await encodeMolecule(row.smiles),mw=mol.descriptors?.molecularWeight;if(mol.status!=='validated'||!Number.isFinite(mw)||mw<=0)continue;
  row.source={...row.source,conversion:{originalAmount:row.amount,originalUnit:row.unit,molecularWeight:mw,smiles:row.smiles,basis:'RDKit exact saved formula; mmol × g/mol / 1000'}};
  row.amount=from.value*mw/1000;row.unit='g';
 }
 return rows;
}

export function procurementNextSteps(settings,cost){
 const steps=[];
 if(!settings.country)steps.push('设置实验室国家／地区后，才能匹配可配送的供应商。');
 if(!settings.onlineQuotes)steps.push('公开查价未开启；可使用已上传报价，或在采购设置中开启公开查价。');
 if(!cost?.requirementCount)steps.push('方案尚无可提取的试剂用量；请补充实验规模或用量。');
 if(cost?.missing?.length)steps.push('自动整理的用量和报价已保留，只需核对标出的缺项。');
 return steps;
}

// Estimates have a deliberately narrower scope than the procurement budget gate.
// Only observed prices with exact identity and unambiguous specifications enter them.
export async function estimateReactionCosts(candidates,requirements,quotes,online,settings){
 const publicQuotes=[];
 for(const entry of online||[])for(const raw of entry.rows||[])try{publicQuotes.push({...normalizeQuote(raw,{source:raw.source}),status:'unverified'});}catch{/* incomplete listings remain visible, never become invented prices */}
 const all=[...quotes,...publicQuotes],estimates=[];
 for(const c of candidates){
  const needs=requirements.filter(r=>r.candidateId===c.id),missing=[],lines=[];
  for(const need of needs){
   if(!need.amount||(!need.cas&&!need.smiles)){missing.push(`${need.name||c.name}：用量或身份待确认`);continue;}
   const matches=all.filter(q=>q.price!==null&&(need.cas&&q.cas===need.cas||need.smiles&&q.smiles===need.smiles)&&(!need.form||need.form.toLowerCase()===q.form.toLowerCase())&&(!need.purity||need.purity===q.purity)&&(!need.concentration||need.concentration===q.concentration)&&Number.isFinite(Date.parse(q.date))&&Date.now()-Date.parse(q.date)<=90*86400000&&Date.parse(q.date)<=Date.now()&&(q.kind==='inventory'||settings.country&&(q.shipsTo||[]).includes(settings.country)&&(settings.allowImport||q.country===settings.country)));
   // A solution cannot satisfy an unspecified neat-reagent need even if it is the only quote.
   const suitable=matches.filter(q=>need.concentration?q.concentration===need.concentration:!q.concentration&&!/solution|溶液/i.test(q.form));
   const variants=new Set(suitable.map(q=>JSON.stringify([q.form,q.purity,q.concentration])));if(variants.size!==1){missing.push(`${need.name}：缺报价或规格不唯一（溶液需明确浓度）`);continue;}
   const offers=[];
   for(const [quoteIndex,q] of suitable.entries()){
    const required=quantity(need.amount,need.unit),pack=quantity(q.amount,q.unit),converted=money(q.price,q.currency,settings.currency,settings.fx);if(!converted)continue;
    let requiredAmount=required.value,conversion=null;
    if(required.kind!==pack.kind){if(required.kind!=='amount'||pack.kind!=='mass'||!need.smiles||q.concentration)continue;const mol=await encodeMolecule(need.smiles),mw=mol.descriptors?.molecularWeight;if(mol.status!=='validated'||!mw)continue;requiredAmount=required.value*mw/1000;conversion={molecularWeight:mw,smiles:need.smiles};}
    offers.push({quoteIndex,name:need.name,screeningId:need.screeningId||null,consumption:requiredAmount/pack.value*converted.value,price:converted.value,originalPrice:q.price,originalCurrency:q.currency,fx:converted,source:q.source,url:q.url,status:q.status,form:q.form,purity:q.purity,conversion});
   }
   offers.sort((a,b)=>Number(b.status==='confirmed')-Number(a.status==='confirmed')||a.consumption-b.consumption);
   if(offers.length){
    const comparison=compareSupplierOffers(suitable,settings,need),group=comparison.groups.filter(g=>g.selected.some(s=>offers.some(o=>o.quoteIndex===s.index))).sort((a,b)=>b.count-a.count)[0],indices=new Set(group?.selected.map(s=>s.index)||[]);
    const samples=offers.filter(o=>indices.has(o.quoteIndex)&&o.status===offers[0].status);
    if(samples.length)lines.push({...samples[0],price:null,originalPrice:null,url:'',consumption:median(samples.map(o=>o.consumption)),quoteCount:samples.length,method:'supplier-median',source:{kind:'supplier-median',offers:samples.map(o=>({url:o.url,...o.source}))},comparison});
    else lines.push({...offers[0],quoteCount:1,method:'single-quote'});
   }else missing.push(`${need.name}：计价单位或汇率尚不匹配`);
  }
  const count=new Set(needs.map(r=>r.screeningId||c.id)).size;
  estimates.push({candidateId:c.id,currency:settings.currency,consumptionSubtotal:lines.length?lines.reduce((n,l)=>n+l.consumption,0):null,covered:lines.length,required:needs.length,screeningCount:count,allListedPriced:needs.length>0&&lines.length===needs.length,missing,lines,scope:'已列反应投料的参考消耗费用；不含后处理、耗材、税运费、人工和设备，不是新增采购总额。'});
 }
 return estimates;
}
export function estimatedCostDimension(estimate,peers){
 if(!estimate?.allListedPriced||!estimate.screeningCount)return null;
 const values=peers.filter(p=>p.allListedPriced&&p.screeningCount&&p.currency===estimate.currency).map(p=>p.consumptionSubtotal/p.screeningCount).sort((a,b)=>a-b);
 if(values.length<2)return null;
 const median=values.length%2?values[(values.length-1)/2]:(values[values.length/2-1]+values[values.length/2])/2,value=estimate.consumptionSubtotal/estimate.screeningCount,ratio=median===0?(value===0?1:Infinity):value/median;
 return {key:'cost',score:ratio<=.5?4:ratio<=1?3:ratio<=2?2:ratio<=4?1:0,basis:'rule',provisional:true,mode:'estimated-reaction-consumption-v1',reason:`已列反应投料每组参考消耗 ${value.toFixed(2)} ${estimate.currency}，本轮可比候选中位数 ${median.toFixed(2)} ${estimate.currency}；仅作相对成本暂估。`,sources:estimate.lines.flatMap(l=>l.source?.kind==='supplier-median'?l.source.offers.map(s=>({title:l.name,...s})):[{title:l.name,url:l.url,...l.source}]),assumptions:[estimate.scope,'规格采用唯一匹配的报价规格，仍需研究人员核对；公开报价未等同采购确认。','多个可比供应商用中位价暂估；只有一条报价时明确保留单条依据。'],missing:['实际采购、后处理及其他费用核对']};
}
