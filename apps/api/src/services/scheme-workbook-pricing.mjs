import {encodeMolecule} from '@auto-r/chemistry';
import {molarPriceSummaries} from './procurement-molar.mjs';
import {validCas} from './procurement-extraction.mjs';
import {isNoReagent} from './procurement-identity.mjs';

const text=value=>String(value??'').trim();
const structure=m=>m?.canonicalSmiles||m?.smiles||m?.source?.identity?.smiles||'';
const number=value=>Number.isFinite(value)?Number(value.toPrecision(6)):null;
const safeUrl=value=>/^https:\/\/[^\s]+$/i.test(text(value))?text(value):'';
const current=p=>p?.value&&p.basis!=='unknown'&&p.evidence?.source?.available!==false;

// All inputs are saved records. Export performs local identity/conversion work
// only: it never starts a web lookup, a model call, or a new assessment.
export async function schemeWorkbookPricing(experiments,procurement={}, {encode=encodeMolecule,now=Date.now()}={}){
 const settings={currency:'USD',...procurement.settings},online=procurement.online||[],cache=new Map(),priceCache=new Map();
 // Public lookups persist their exchange-rate evidence on each lookup, not in
 // lab preferences. Reuse it just as the scoring pipeline does.
 settings.fx=[...(settings.fx||[])];
 for(const entry of online)for(const rate of entry.fx||[])if(!settings.fx.some(f=>f.from===rate.from&&f.to===rate.to))settings.fx.push(rate);
 const molecule=async smiles=>{
  if(!smiles)return null;
  if(!cache.has(smiles))cache.set(smiles,encode(smiles));
  return cache.get(smiles);
 };
 const canonical=async m=>{const parsed=await molecule(structure(m));return parsed?.status==='validated'?parsed.canonicalSmiles:'';};
 const quotes=[...(procurement.quotes||[]),...online.flatMap(entry=>(entry.rows||[]).map(q=>({
  ...q,source:{...q.source,...(!structure(q)&&q.cas&&q.cas===entry.identity?.cas?{identity:entry.identity}:{})},
 })))];
 const prepared=await Promise.all(quotes.map(async q=>({quote:q,smiles:await canonical(q)})));
 async function price(reagent){
  const smiles=await canonical(reagent),cas=validCas(reagent.cas)?reagent.cas:'';
  const key=JSON.stringify([smiles,cas,reagent.form,reagent.purity,reagent.concentration]);
  if(priceCache.has(key))return priceCache.get(key);
  // A matching CAS must never override a contradictory or invalid structure.
  const matched=prepared.filter(({quote:q,smiles:qs})=>{
   if(structure(reagent)&&!smiles||structure(q)&&!qs)return false;
   if(smiles&&qs&&smiles!==qs||cas&&q.cas&&cas!==q.cas)return false;
   return Boolean(smiles&&qs===smiles||cas&&q.cas===cas);
  }).map(p=>p.quote);
  const possibleCas=[...new Set([cas,...matched.map(q=>q.cas)].filter(validCas))];
  const resolvedCas=possibleCas.length===1?possibleCas[0]:cas;
  const candidate={id:'reagent',name:reagent.name,canonicalSmiles:smiles,cas:resolvedCas};
  const [summary]=await molarPriceSummaries([candidate],matched,online.map(e=>({...e,rows:[]})),settings,{encode:molecule,now});
  const value={...summary,cas:resolvedCas,identityMissing:!smiles&&!cas};priceCache.set(key,value);return value;
 }
 const summaries=[];
 for(const experiment of experiments){
  const {screen,reactants}=experiment;
  const requirements=(procurement.requirements||[]).filter(r=>r.candidateId===screen.candidateId&&(!r.screeningId||r.screeningId===screen.id||r.screeningId===screen.label));
  const reagents=[...reactants];
  // Attach saved structured condition identities by their parameter field. A
  // free-text solvent/additive remains unpriced rather than guessing its CAS.
  for(const field of ['catalyst','ligand','base','solvent','additives']){
   const p=screen.parameters?.[field];if(!current(p)||isNoReagent(p.value))continue;
   const saved=requirements.filter(r=>r.source?.field===field);
   reagents.push(...(saved.length?saved:[{name:text(p.value)}]));
  }
  const parts=[],urls=new Set(),seen=new Set();
  for(const reagent of reagents){
   const id=JSON.stringify([await canonical(reagent),reagent.cas||'',reagent.name||'']);
   if(seen.has(id))continue;seen.add(id);
   const summary=await price(reagent),name=reagent.name||'名称待确认';
   const selected=summary.groups.find(g=>g.id===summary.selectedGroupId)?.samples||[];
   // When only conversion evidence is missing, retain an explicitly labelled
   // package price. Expired or region-ineligible prices are not presented as current.
   const packageOffer=summary.offers.find(o=>/密度|分子量|币种换算|摩尔浓度/.test(o.issue||'')&&Number(o.packagePrice)>0);
   const status=summary.median!==null?`${number(summary.median)} ${summary.currency}/mmol（参考中位价）`:packageOffer?`${packageOffer.packagePrice} ${packageOffer.originalCurrency} / ${packageOffer.packageAmount} ${packageOffer.packageUnit}（包装价，摩尔单价待换算）`:'暂无报价';
   const sources=[...new Set((selected.length?selected:packageOffer?[packageOffer]:[]).map(o=>safeUrl(o.url)).filter(Boolean))];
   sources.forEach(url=>urls.add(url));
   parts.push([`${name}：${status}`,...sources].join('\n'));
  }
  summaries.push({text:parts.join('\n\n')||'暂无试剂信息',url:urls.size===1?[...urls][0]:null});
 }
 return {summaries,note:'价格取自本项目已保存报价，导出不联网查价。摩尔单价按当前采购设置换算，不含税运费，不等于每次实验费用；无法换算时明确标注包装价。'};
}
