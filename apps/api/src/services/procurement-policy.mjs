import {priorityHash} from './recommendation-policy.mjs';

export const CURRENCIES=['USD','CNY','EUR','GBP','AUD','JPY','CAD','CHF','HKD','SGD'];
export const DEFAULT_LAB={country:'',city:'',postalCode:'',currency:'USD',preferredSuppliers:[],allowImport:false,maxLeadDays:null,budget:null,selectionCount:8,onlineQuotes:true,fx:[]};
const clean=(v,n=200)=>String(v??'').trim().slice(0,n);
const finite=(v,optional=false)=>{if(optional&&(v===undefined||v===null||v===''))return null;const n=Number(v);if(v===null||v===''||!Number.isFinite(n)||n<0)throw new Error('金额和数量必须是非负有限数值。');return n;};
export function normalizeLab(input={}){
 const settings={...DEFAULT_LAB,...input};
 if(!CURRENCIES.includes(settings.currency))throw new Error('不支持该预算币种。');
 const country=clean(settings.country).toUpperCase();if(country&&!/^[A-Z]{2}$/.test(country))throw new Error('国家请使用两位代码，例如 CN、AU、US。');
 const fx=(settings.fx||[]).slice(0,30).map(r=>{const from=clean(r.from,3).toUpperCase(),to=clean(r.to,3).toUpperCase(),rate=finite(r.rate);if(!CURRENCIES.includes(from)||!CURRENCIES.includes(to)||!rate||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!clean(r.source))throw new Error('汇率需要币种、正汇率、日期与来源。');return {from,to,rate,date:r.date,source:clean(r.source,500)};});
 const selectionCount=Number(settings.selectionCount);if(!Number.isInteger(selectionCount)||selectionCount<1||selectionCount>30)throw new Error('推荐数量应为 1–30。');
 return {country,city:clean(settings.city),postalCode:clean(settings.postalCode,30),currency:settings.currency,preferredSuppliers:(settings.preferredSuppliers||[]).map(s=>clean(s)).slice(0,20),allowImport:settings.allowImport===true,maxLeadDays:finite(settings.maxLeadDays,true),budget:finite(settings.budget,true),selectionCount,onlineQuotes:settings.onlineQuotes===true,fx};
}
const UNITS={ug:['mass',.000001],mg:['mass',.001],g:['mass',1],kg:['mass',1000],ul:['volume',.001],ml:['volume',1],l:['volume',1000],umol:['amount',.001],mmol:['amount',1],mol:['amount',1000]};
export function quantity(value,unit){const key=clean(unit,12).toLowerCase().replaceAll('μ','u').replaceAll('µ','u'),spec=UNITS[key];if(!spec)throw new Error(`不支持的用量单位：${unit}`);return {kind:spec[0],value:finite(value)*spec[1],unit:key};}
export function money(value,currency,target,fx=[]){
 if(currency===target)return {value,rate:1,from:currency,to:target,date:null,source:'same-currency'};
 const row=[...fx].reverse().find(r=>r.from===currency&&r.to===target);if(row)return {...row,value:value*row.rate};
 const reverse=[...fx].reverse().find(r=>r.from===target&&r.to===currency);if(reverse)return {...reverse,from:currency,to:target,rate:1/reverse.rate,value:value/reverse.rate};
 return null;
}
export function normalizeQuote(raw,{source={},now=new Date().toISOString()}={}){
 const q={name:clean(raw.name),cas:clean(raw.cas,40),smiles:clean(raw.smiles,2000),supplier:clean(raw.supplier),sku:clean(raw.sku),form:clean(raw.form),purity:clean(raw.purity),concentration:clean(raw.concentration),currency:clean(raw.currency,3).toUpperCase(),country:clean(raw.country,2).toUpperCase(),shipsTo:clean(raw.shipsTo,300).toUpperCase().split(/[;,，\s]+/).filter(Boolean),unit:clean(raw.unit,12),kind:raw.kind==='inventory'?'inventory':'quote',date:clean(raw.date,10),url:clean(raw.url,2000),status:raw.status==='confirmed'?'confirmed':'unverified',source};
 if(!q.cas&&!q.smiles)throw new Error('报价或库存需提供 CAS 或 SMILES，名称不能唯一识别规格。');
 if(q.url&&!/^https:\/\/[^\s]+$/i.test(q.url))throw new Error('报价链接必须为 HTTPS。');
 if(!q.form||!q.purity)throw new Error('请补充形态／盐型及纯度，避免不同规格误匹配。');
 if(!q.date||!Number.isFinite(Date.parse(q.date)))throw new Error('请提供报价／库存核对日期。');
 q.amount=finite(raw.amount);if(!q.amount)throw new Error('包装或库存量必须大于 0。');quantity(q.amount,q.unit);
 q.price=q.kind==='inventory'&&(raw.price==null||raw.price==='')?null:finite(raw.price);
 if(q.price!==null&&!CURRENCIES.includes(q.currency))throw new Error('请明确报价币种。');
 q.shipping=finite(raw.shipping,true);q.tax=finite(raw.tax,true);q.leadDays=finite(raw.leadDays,true);
 q.lot=clean(raw.lot); // Separate physical lots need separate identifiers.
 q.stockKey=priorityHash([q.cas||q.smiles,q.form.toLowerCase(),q.purity.toLowerCase(),q.concentration.toLowerCase(),q.supplier,q.sku,q.lot]);
 // Acquisition/review timestamps must not turn the same stock row into new inventory.
 q.observedAt=now;q.id=priorityHash({...q,source:undefined,observedAt:undefined,status:undefined});return q;
}
export function specificationMatches(need,q){
 const identity=need.cas&&q.cas?need.cas===q.cas:need.smiles&&q.smiles?need.smiles===q.smiles:false;
 return !!identity&&['form','purity','concentration'].every(k=>clean(need[k]).toLowerCase()===clean(q[k]).toLowerCase())&&!!need.form&&!!need.purity;
}
export function normalizeRequirements(rows,candidateIds){
 if(!Array.isArray(rows)||rows.length>1000)throw new Error('用量清单格式无效。');
 return rows.map(r=>{if(!candidateIds.includes(r.candidateId))throw new Error('用量必须关联本轮候选。');if(!r.cas&&!r.smiles&&!r.name)throw new Error('用量需要化合物身份或待确认名称。');if(r.amount!=null&&!quantity(r.amount,r.unit).value)throw new Error('实验用量必须大于 0。');return {candidateId:r.candidateId,name:clean(r.name),cas:clean(r.cas),smiles:clean(r.smiles,2000),form:clean(r.form),purity:clean(r.purity),concentration:clean(r.concentration),amount:r.amount==null?null:finite(r.amount),unit:clean(r.unit),scopeComplete:r.scopeComplete===true,screeningId:clean(r.screeningId),source:r.source||null};});
}
export function deriveSchemeRequirements(source,quotes=[]){
 const rows=[];
 const number=p=>p&&p.basis!=='unknown'&&p.evidence?.source?.available!==false&&/^\d+(?:\.\d+)?$/.test(String(p.value).trim())?Number(p.value):null;
 const amount=p=>{const n=number(p);if(n===null||n<=0)return null;try{return {...quantity(n,p.unit),amount:n,unit:p.unit};}catch{return null;}};
 for(const screening of source.screenings||[]){
  const c=source.candidates.find(c=>c.id===screening.candidateId),p=screening.parameters||{};if(!c)continue;
  const scale=amount(p.scale)||amount(p.amount),baseEq=number(p.substrate1Equivalents),reference=scale?.kind==='amount'&&baseEq>0?scale.value/baseEq:null;
  const add=(m,a,field)=>{
   const matching=quotes.filter(q=>q.status==='confirmed'&&(m.cas&&q.cas===m.cas||(m.canonicalSmiles||m.smiles)&&q.smiles===(m.canonicalSmiles||m.smiles)));
   const specs=new Set(matching.map(q=>JSON.stringify([q.form,q.purity,q.concentration]))),q=specs.size===1?matching[0]:null;
   rows.push({candidateId:c.id,name:m.name||'',cas:m.cas||q?.cas||'',smiles:m.canonicalSmiles||m.smiles||q?.smiles||'',form:q?.form||'',purity:q?.purity||'',concentration:q?.concentration||'',amount:a?.amount==null?null:Number(a.amount.toPrecision(12)),unit:a?.unit||'mmol',scopeComplete:false,screeningId:screening.id||screening.label||'',source:{kind:'scheme-parameter',field,screeningLabel:screening.label||'',scoringRowKey:priorityHash([screening.sourceCandidateId||c.id,screening.sourceScreeningKey||screening.id||screening.label||source.screenings.indexOf(screening),field]),basis:p[field]?.basis||'derived',note:'根据已保存方案提取；未确认完整试剂清单，未计后处理及耗材。'}});
  };
  const reactants=c.reactants?.length?c.reactants:[c];
  reactants.forEach((m,i)=>{const eq=number(p[`substrate${i+1}Equivalents`]);add(m,i===0?scale:reference!==null&&eq>0?{amount:reference*eq,unit:'mmol'}:null,i===0?(amount(p.scale)?'scale':'amount'):`substrate${i+1}Equivalents`);});
  for(const [field,eqKey] of [['catalyst','catalystEquivalents'],['ligand','ligandEquivalents'],['base','baseEquivalents'],['solvent','solventVolume']]){
   const param=p[field];if(!param?.value||param.basis==='unknown'||param.evidence?.source?.available===false||/^(?:(?:拟|暂拟|计划)?\s*(?:不(?:额外|另行|另外|再)?(?:添加|加入|使用)|无(?:需|外加|额外|另加)?(?:催化剂|添加剂|配体|碱)?|未添加)|none|no\s+(?:added\s+)?(?:catalyst|additive|base|ligand))\s*[。.]?$/i.test(param.value.trim()))continue;
   const name=String(param.value).split(/[；;，]/)[0].trim(),eq=number(p[eqKey]);
   add({name},field==='solvent'?amount(p.solventVolume):reference!==null&&eq>0?{amount:reference*eq,unit:'mmol'}:null,field);
  }
  if(p.additives?.value&&!/^(none|无|(?:拟|暂拟|计划)?不(?:额外|另行|另外|再)?(?:添加|加入|使用)|未添加|除所列.*不另加)/i.test(p.additives.value.trim()))add({name:p.additives.value},null,'additives');
 }
 return rows;
}
export function pricePortfolio(candidateIds,requirements,quotes,lab,{now=new Date(),maxAgeDays=90}={}){
 const missing=[],lines=[],groups=new Map();let consumptionTotal=0,purchaseTotal=0,consumptionComplete=true;
 for(const id of candidateIds)if(!requirements.some(r=>r.candidateId===id&&r.scopeComplete))missing.push(`${id}：实验试剂清单／用量尚未确认完整`);
 if(missing.length)consumptionComplete=false;
 const seen=new Map();
 const included=requirements.filter(r=>candidateIds.includes(r.candidateId)).filter(r=>{
  if(!r.source?.scoringRowKey)return true;
  const key=priorityHash([r.source.scoringRowKey,r.name,r.cas,r.smiles,r.form,r.purity,r.concentration,r.amount,r.unit,r.screeningId]);
  const previous=seen.get(key);if(previous&&previous!==r.candidateId)return false;
  seen.set(key,r.candidateId);return true;
 });
 for(const r of included){if(!r.amount||(!r.cas&&!r.smiles)){missing.push(`${r.name||r.candidateId}：${!r.amount?'用量待补充':'CAS／结构身份待确认'}`);consumptionComplete=false;continue;}const v=quantity(r.amount,r.unit),match=quotes.find(q=>specificationMatches(r,q)),identity=match?.cas||r.cas||r.smiles,key=priorityHash([identity,...['form','purity','concentration'].map(k=>clean(r[k]).toLowerCase()),v.kind]);const old=groups.get(key);if(old)old.required+=v.value;else groups.set(key,{...r,required:v.value,kind:v.kind});}
 for(const need of groups.values()){
  const matching=quotes.filter(q=>q.status==='confirmed'&&specificationMatches(need,q)&&quantity(q.amount,q.unit).kind===need.kind&&(now-new Date(q.date))/86400000<=maxAgeDays&&new Date(q.date)<=now);
  const stock=matching.filter(q=>q.kind==='inventory'),stockAmount=stock.reduce((s,q)=>s+quantity(q.amount,q.unit).value,0),toBuy=Math.max(0,need.required-stockAmount);
  const offers=matching.filter(q=>q.kind==='quote'&&lab.country&&q.shipsTo.includes(lab.country)&&(lab.allowImport||q.country===lab.country)&&(lab.maxLeadDays===null||q.leadDays!==null&&q.leadDays<=lab.maxLeadDays)).flatMap(q=>{const converted=money(q.price,q.currency,lab.currency,lab.fx);if(!converted)return [];const pack=quantity(q.amount,q.unit).value,packs=Math.ceil(toBuy/pack),extras=q.shipping===null||q.tax===null?null:money(q.shipping+q.tax,q.currency,lab.currency,lab.fx)?.value;return [{q,pack,packs,converted,extras,total:packs*converted.value+(packs?extras||0:0)}];}).sort((a,b)=>a.total-b.total||Number(lab.preferredSuppliers.includes(b.q.supplier))-Number(lab.preferredSuppliers.includes(a.q.supplier)));
  // An unknown fee is never an established zero; prefer fully priced offers.
  offers.sort((a,b)=>Number(a.extras===null)-Number(b.extras===null)||a.total-b.total||Number(lab.preferredSuppliers.includes(b.q.supplier))-Number(lab.preferredSuppliers.includes(a.q.supplier)));
  const offer=offers[0];let purchase=0;
  if(toBuy&&!offer)missing.push(`${need.name||need.cas}：缺少适用地区、规格、交期或汇率的确认报价`);
  else if(offer&&toBuy){purchase=offer.total;purchaseTotal+=purchase;if(offer.extras===null)missing.push(`${need.name||need.cas}：运费／税费待确认`);}
  // Value inventory at its actual recorded unit cost; do not treat in-stock as free.
  let stockUsed=Math.min(stockAmount,need.required),consumption=0;
  for(const s of stock){const size=quantity(s.amount,s.unit).value,used=Math.min(stockUsed,size);stockUsed-=used;if(!used)continue;const m=s.price===null?null:money(s.price,s.currency,lab.currency,lab.fx);if(!m)consumptionComplete=false;else consumption+=used/size*m.value;}
  if(toBuy){if(offer)consumption+=toBuy/offer.pack*offer.converted.value;else consumptionComplete=false;}
  consumptionTotal+=consumption;lines.push({name:need.name,cas:need.cas,required:need.required,unitKind:need.kind,stockUsed:Math.min(stockAmount,need.required),purchaseAmount:toBuy,packages:offer?.packs??null,quote:offer?.q||null,fx:offer?.converted||null,purchase,consumption});
 }
 const pricedLines=lines.filter(l=>l.quote||l.stockUsed>=l.required).length;
 return {currency:lab.currency,complete:missing.length===0,missing,consumptionTotal:consumptionComplete?Math.round(consumptionTotal*100)/100:null,purchaseTotal:Math.round(purchaseTotal*100)/100,pricedLines,requirementCount:included.length,screeningCount:new Set(included.map(r=>r.screeningId||r.candidateId)).size,lines,pricingBoundary:'confirmed specifications; package rounding; shipping/tax per line; shared inventory aggregated; no reservation'};
}
export function costDimension(cost,budget,{peerCosts=[]}={}){
 if(!cost?.complete)return {key:'cost',score:null,basis:'unknown',reason:'已有报价可显示费用小计；尚缺完整可比费用，不能据此给出成本效率分。',sources:[],assumptions:[],missing:cost?.missing||['报价与用量']};
 if(budget===null||budget===undefined){
  const peers=peerCosts.filter(c=>c.complete&&c.currency===cost.currency&&c.consumptionTotal!==null&&c.screeningCount>0).map(c=>c.consumptionTotal/c.screeningCount).sort((a,b)=>a-b);
  if(peers.length<2||cost.consumptionTotal===null||!cost.screeningCount)return {key:'cost',score:null,basis:'unknown',reason:'费用已计算，不需要预算；成本评分还需至少两个完整的同币种候选作比较，或设置预算。',sources:[],assumptions:[],missing:['可比候选费用或预算']};
  const median=peers.length%2?peers[(peers.length-1)/2]:(peers[peers.length/2-1]+peers[peers.length/2])/2,value=cost.consumptionTotal/cost.screeningCount,ratio=median===0?(value===0?1:Infinity):value/median;
  return {key:'cost',score:ratio<=.5?4:ratio<=1?3:ratio<=2?2:ratio<=4?1:0,basis:'rule',reason:`无预算比较：每组试剂消耗 ${value.toFixed(2)} ${cost.currency}，本轮候选中位数 ${median.toFixed(2)} ${cost.currency}。`,sources:cost.lines.flatMap(l=>l.quote?[l.quote.source]:[]),assumptions:['仅比较本轮完整清单的平均每组试剂消耗；不含人工、设备折旧和产率，不表示绝对便宜'],missing:[],mode:'relative-consumption-v1'};
 }
 const ratio=budget===0?(cost.purchaseTotal===0?0:Infinity):cost.purchaseTotal/budget;
 return {key:'cost',score:ratio>1?0:ratio>.5?1:ratio>.25?2:ratio>.1?3:4,basis:'rule',reason:`新增采购 ${cost.purchaseTotal} ${cost.currency}；预算 ${budget} ${cost.currency}。`,sources:cost.lines.flatMap(l=>l.quote?[l.quote.source]:[]),assumptions:['按已确认完整试剂清单比较采购预算占用；不重复评价信息价值'],missing:[]};
}
