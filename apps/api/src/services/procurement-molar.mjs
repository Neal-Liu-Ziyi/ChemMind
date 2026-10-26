import {encodeMolecule} from '@auto-r/chemistry';
import {quantity,money} from './procurement-policy.mjs';
import {median} from './procurement-comparison.mjs';
import {priorityHash} from './recommendation-policy.mjs';
import {publicQuoteText} from './procurement-model.mjs';

export function catalogueDensity(identity,pages){
 if(!identity?.cas||!identity.smiles)return null;
 for(const page of pages||[]){
  if(page.url!==`https://www.chemicalbook.com/CAS_${identity.cas}.htm`)continue;
  const text=publicQuoteText(page.html),matches=[...text.matchAll(/(?:^|\s)(?:密度|density)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*g\s*\/\s*(?:m[lL]|cm(?:\^?3|³))\s+(?:at\s+|@\s*)?(20|25)\s*°?\s*C\b/gi)];
  if(matches.length&&new Set(matches.map(m=>`${m[1]}:${m[2]}`)).size===1){const m=matches[0],value=Number(m[1]);if(value>0&&value<30)return {value,unit:'g/mL',temperature:Number(m[2]),smiles:identity.smiles,source:{url:page.url,text:m[0].trim(),pageHash:priorityHash(page.html),observedAt:page.observedAt}};}
 }
 return null;
}

// Physical properties are read only after exact structure -> CID verification.
// No model-estimated density and no density=1 fallback.
export async function readVerifiedDensity(identity,{read,signal}){
 if(!identity?.cid||!identity.smiles)return null;
 const url=`https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${identity.cid}/JSON?heading=Density`;
 const response=await read(url,{signal});if(response.status!==200)return null;
 const body=JSON.parse(response.text);if(body.Record?.RecordNumber!==identity.cid)return null;
 const found=[];
 const visit=sections=>{for(const section of sections||[]){if(section.TOCHeading==='Density')for(const info of section.Information||[])for(const value of info.Value?.StringWithMarkup||[]){
  const text=value.String||'';
  // Only explicit g/mL (or equivalent g/cm3) at room temperature. Ranges,
  // relative density, vapour density and unspecified conditions are excluded.
  const m=text.match(/(?<![\d.\-–~])\b(\d+(?:\.\d+)?)\s*g\s*\/\s*(?:m[lL]|cm(?:\^?3|³)|cu\.?\s*cm)\b/i);
  if(!m||/vapou?r|gas|relative|solution|水溶液|溶液/i.test(text)||/\d\s*[-–~]\s*$/.test(text.slice(0,m.index)))continue;
  const temp=text.match(/(?:at\s*)?(20|25)\s*(?:°\s*|deg\.?\s*)?C\b/i);if(!temp)continue;
  const n=Number(m[1]);if(n>0&&n<30)found.push({value:n,unit:'g/mL',temperature:Number(temp[1]),smiles:identity.smiles,source:{url,text,referenceNumber:info.ReferenceNumber,observedAt:new Date().toISOString()}});
 }visit(section.Section);}};visit(body.Record.Section);
 const at=found.some(x=>x.temperature===20)?20:25,values=found.filter(x=>x.temperature===at);
 if(!values.length||new Set(values.map(x=>x.value)).size!==1)return null;
 return values[0];
}
const clean=v=>String(v||'').trim().toLowerCase();
const molarity=value=>{const m=String(value||'').trim().match(/^(\d+(?:\.\d+)?)\s*(M|mol\s*\/\s*[lL]|mmol\s*\/\s*m[lL])$/);return m&&Number(m[1])>0?Number(m[1]):null;};
export async function molarPriceSummaries(candidates,quotes,online,settings,{encode=encodeMolecule,now=Date.now()}={}){
 const cache=new Map(),molecule=async smiles=>{if(!cache.has(smiles))cache.set(smiles,encode(smiles));return cache.get(smiles);};
 const rows=[...quotes,...online.flatMap(o=>o.rows||[])],result=[];
 for(const c of candidates){
  const smiles=c.canonicalSmiles||c.smiles,model=smiles?await molecule(smiles):null,mw=model?.status==='validated'?model.descriptors?.molecularWeight:null;
  const entries=online.filter(o=>o.identity?.smiles===model?.canonicalSmiles),cas=c.cas||entries[0]?.identity?.cas;
  const offers=[],missing=[];
  if(c.scoringTarget?.status==='unresolved'){result.push({candidateId:c.id,name:c.name,currency:settings.currency,unit:'mmol',median:null,groups:[],offers:[],missing:['可变底物身份待明确']});continue;}
  const seen=new Set();
  for(const q of rows){
   const qSmiles=q.smiles||(q.source?.identity?.smiles),bySmiles=qSmiles&&model?.status==='validated'&&(await molecule(qSmiles))?.canonicalSmiles===model.canonicalSmiles;
   if(!(cas&&q.cas===cas)&&!bySmiles)continue;
   const fingerprint=priorityHash([q.cas,q.smiles,q.supplier,q.sku,q.amount,q.unit,q.price,q.currency,q.url]);if(seen.has(fingerprint))continue;seen.add(fingerprint);
   const offer={supplier:q.supplier||'',url:q.url||q.source?.url||'',date:q.date,form:q.form||'',purity:q.purity||'',concentration:q.concentration||'',packageAmount:q.amount,packageUnit:q.unit,packagePrice:q.price,originalCurrency:q.currency,source:q.source,status:q.status,unitPrice:null,unit:'mmol',currency:settings.currency,grade:'laboratory'};
   try{
    if(q.price===null||q.price===''||!Number.isFinite(Number(q.price))||Number(q.price)<=0)throw new Error('缺少有效采购报价；库存不等于免费');
    if(!Number.isFinite(Date.parse(q.date))||Date.parse(q.date)>now||now-Date.parse(q.date)>90*86400000)throw new Error('报价日期缺失或超过90天');
    if(settings.country&&q.country&&q.country!==settings.country&&!settings.allowImport)throw new Error('报价来自其他采购地区，当前未允许进口');
    const destinations=Array.isArray(q.shipsTo)?q.shipsTo:String(q.shipsTo||'').split(/[;,，\s]+/).filter(Boolean);
    if(settings.country&&destinations.length&&!destinations.includes(settings.country))throw new Error('报价明确的配送范围不含当前采购地区');
    const pack=quantity(q.amount,q.unit);if(!pack.value)throw new Error('包装量无效');
    offer.grade=/\bstandard\b|reference material|标准品|对照品/i.test(`${q.name||''} ${q.form||''} ${q.purity||''}`)?'reference-standard':pack.kind==='mass'&&pack.value>=1000||pack.kind==='volume'&&pack.value>=5000?'bulk-package':'laboratory';
    const converted=money(Number(q.price),q.currency,settings.currency,settings.fx||[]);if(!converted)throw new Error('缺少币种换算依据');
    const concentration=molarity(q.concentration),solution=Boolean(q.concentration)||/solution|溶液/i.test(q.form||'');
    let mmol,conversion;
    if(pack.kind==='amount'){mmol=pack.value;conversion={method:'declared-molar-package'};}
    else if(solution){if(pack.kind!=='volume'||!concentration)throw new Error('溶液需要明确摩尔浓度及体积包装');mmol=pack.value*concentration;conversion={method:'volume-times-molarity',molarity:concentration};}
    else{
     if(!Number.isFinite(mw)||mw<=0)throw new Error('缺少精确结构对应的分子量');
     if(pack.kind==='mass'){mmol=pack.value/mw*1000;conversion={method:'mass-over-molecular-weight',molecularWeight:mw,smiles:model.canonicalSmiles};}
     else{
      const density=q.density||entries.find(e=>e.density?.smiles===model.canonicalSmiles)?.density;
      if(!density||density.smiles!==model.canonicalSmiles||density.unit!=='g/mL'||!density.source?.url||!density.source?.text||!(density.value>0))throw new Error('已取得体积报价；缺少可核对密度，暂不能换算摩尔单价');
      mmol=pack.value*density.value/mw*1000;conversion={method:'volume-times-density-over-molecular-weight',molecularWeight:mw,smiles:model.canonicalSmiles,density};
     }
    }
    if(!Number.isFinite(mmol)||mmol<=0)throw new Error('有效物质的量无法确定');
    Object.assign(offer,{unitPrice:converted.value/mmol,mmol,fx:converted,conversion,assumptions:[solution?'按标示溶质浓度计算':'按标示化合物名义物质的量计算，不作纯度折算',!q.form?'形态未标明，暂按对应 CAS 化合物；采购前核对是否为溶液或其他形态':'',!q.purity?'纯度未提供，价格仅作暂估':'','不含运费、税费或实验用量'].filter(Boolean)});
   }catch(e){offer.issue=e.message;missing.push(e.message);}
   offers.push(offer);
  }
  const grouped=new Map();
  for(const offer of offers.filter(o=>o.unitPrice!==null)){
   const key=JSON.stringify([offer.grade,clean(offer.form),clean(offer.purity),clean(offer.concentration)]);
   if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(offer);
  }
  const groups=[...grouped].map(([key,group])=>{
   // One deterministic package per supplier, not the cheapest cherry-picked quote.
   const suppliers=new Map();for(const o of [...group].sort((a,b)=>a.mmol-b.mmol||a.url.localeCompare(b.url))){const supplier=clean(o.supplier)||o.url||'unidentified';if(!suppliers.has(supplier))suppliers.set(supplier,o);}
   const all=[...suppliers.values()].sort((a,b)=>(a.supplier||a.url).localeCompare(b.supplier||b.url));
   const samples=all.length<=5?all:Array.from({length:5},(_,i)=>all[Math.round(i*(all.length-1)/4)]);
   return {id:priorityHash(key),grade:group[0].grade,form:group[0].form,purity:group[0].purity,concentration:group[0].concentration,median:median(samples.map(o=>o.unitPrice)),min:Math.min(...samples.map(o=>o.unitPrice)),max:Math.max(...samples.map(o=>o.unitPrice)),samples,count:samples.length,limited:samples.length<3||samples.some(o=>!o.supplier||!o.purity||!o.form)};
  }).sort((a,b)=>['laboratory','bulk-package','reference-standard'].indexOf(a.grade)-['laboratory','bulk-package','reference-standard'].indexOf(b.grade)||b.count-a.count||a.id.localeCompare(b.id));
  const chosen=groups.find(g=>g.grade!=='reference-standard');
  if(groups.length&&!chosen)missing.push('仅有分析标准品报价，不作为合成底物常规报价');
  result.push({candidateId:c.id,name:c.name,identity:smiles||cas,contextKey:c.scoringTarget?.contextKey||'legacy',priceGrade:chosen?.grade,currency:settings.currency,unit:'mmol',median:chosen?.median??null,min:chosen?.min??null,max:chosen?.max??null,selectedGroupId:chosen?.id||null,groups,offers,missing:[...new Set(offers.length?missing:['未取得该底物身份匹配的有效报价'])],method:'nominal-molar-price-v1; laboratory-packages-first; exclude-reference-standards; most-represented-specification; one-package-per-supplier; max-five-samples',scope:'底物名义摩尔单价，不是实验消耗费用或采购预算'});
 }
 return result;
}
export function molarCostDimension(item,peers){
 if(!(item?.median>0))return null;
 const comparable=peers.filter(p=>p.currency===item.currency&&p.contextKey===item.contextKey&&p.priceGrade===item.priceGrade&&p.median>0);
 const unique=new Map();for(const p of comparable)unique.set(p.identity||p.candidateId,p.median);
 if(unique.size<2)return null;
 const benchmark=median([...unique.values()]),score=100/(1+item.median/benchmark),group=item.groups.find(g=>g.id===item.selectedGroupId);
 return {key:'cost',score,range:[score,score],scale:100,basis:'rule',provisional:true,reason:`底物参考单价 ${item.median.toPrecision(5)} ${item.currency}/mmol；同背景、同包装类别的底物基准中位价 ${benchmark.toPrecision(5)} ${item.currency}/mmol。按 100/(1+单价/基准) 计算，不需要实验投料量。`,sources:group.samples.map(o=>({title:o.supplier||item.name,url:o.url,text:`${o.packageAmount} ${o.packageUnit}：${o.packagePrice} ${o.originalCurrency}`,date:o.date})),assumptions:['基准按本次同反应背景的不同底物冻结，新增候选需新建评分版本','名义物质的量未按纯度折算；规格及最低包装采购额见报价详情','常规小包装与大包装分开比较，分析标准品不参与'],missing:group.limited?['可比报价数量或规格资料有限，暂估待核对']:[],benchmark:{value:benchmark,currency:item.currency,unit:'mmol',candidateIds:comparable.map(p=>p.candidateId)},mode:'nominal-molar-cost-v1',criteria:[]};
}
