import https from 'node:https';
import {isIP} from 'node:net';
import {resolveAndAuthorizeNetworkEgress} from '../../../agent/src/resource-security.mjs';
import {ControlledWebResearchAdapter} from '../../../agent/src/web-research-adapter.mjs';
import {priorityHash} from './recommendation-policy.mjs';
import {htmlTableOffers,validCas} from './procurement-extraction.mjs';
import {compareSupplierOffers} from './procurement-comparison.mjs';
import {resolveProcurementIdentity} from './procurement-identity.mjs';
import {procurementName,procurementQueryName} from './procurement-identity.mjs';

export function relevantPriceLink(link,candidate){
 if(link.promptInjectionDetected)return false;
 let url;try{url=new URL(link.url);}catch{return false;}
 if(url.protocol!=='https:')return false;
 const content=[link.title,link.snippet,decodeURIComponent(url.pathname)].join(' ').toLowerCase();
 const identity=candidate.cas?content.includes(candidate.cas):[candidate.name,procurementQueryName(candidate.name)].filter(Boolean).some(n=>content.includes(n.toLowerCase()));
 return identity||url.hostname==='www.chemicalbook.com'&&/^\/(?:ChemicalProductProperty_(?:CN|EN)_|ProductChemicalProperties|CAS_)/i.test(url.pathname);
}
export function linkedPricePages(html,url){
 const links=[];
 for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi))try{
  const target=new URL(m[1].replace(/&amp;/g,'&'),url);
  target.hash='';
  if(target.protocol==='https:'&&target.hostname==='www.chemicalbook.com'&&/^\/(?:ChemicalProductProperty_CN_|ProductChemicalProperties|SupplyInfo_|Price_)/i.test(target.pathname))links.push(target.href);
 }catch{}
 return [...new Set(links)].filter(u=>u!==url).slice(0,8);
}
const priced=rows=>rows.filter(q=>Number(q.price)>0&&q.amount&&q.unit&&q.currency);
export async function publicVendorLinks(identity,{read=readPublicPriceUrl,signal}={}){
 if(!Number.isSafeInteger(identity?.cid)||!identity.smiles)return [];
 const url=`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${identity.cid}/xrefs/SBURL/JSON`,response=await read(url,{signal});
 if(response.status!==200)return [];
 const records=JSON.parse(response.text).InformationList?.Information||[];
 const domains=['chemicalbook.com','aladdin-e.com','macklin.cn','bidepharm.com','tcichemicals.com','molcore.com','musechem.com','aceschem.com','benritechem.com','oakwoodchemical.com','sigmaaldrich.com'];
 return [...new Set(records.filter(r=>r.CID===identity.cid).flatMap(r=>r.SBURL||[]))].flatMap(link=>{
  try{const u=new URL(link),rank=domains.findIndex(d=>u.hostname===d||u.hostname.endsWith('.'+d));
   return u.protocol==='https:'&&!u.username&&!u.password&&rank>=0?[{url:u.href,rank}]:[];
  }catch{return [];}
 }).sort((a,b)=>a.rank-b.rank||a.url.localeCompare(b.url)).filter((v,i,a)=>a.findIndex(x=>new URL(x.url).hostname===new URL(v.url).hostname)===i).slice(0,3).map(v=>v.url);
}

function mergeOffers(rows){
 const unique=new Map();for(const q of rows){const key=priorityHash([q.url,q.cas,q.supplier,q.sku,q.amount,q.unit,q.price,q.currency,q.form,q.purity,q.concentration]);if(!unique.has(key)||q.source?.kind==='model-public-quote')unique.set(key,q);}return [...unique.values()];
}

export async function readPublicPriceUrl(value,{signal,limit=2_000_000}={}){
 const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443')throw new Error('仅支持公开 HTTPS 商品地址。');
 const auth=await resolveAndAuthorizeNetworkEgress({url:url.href,method:'GET',dataClass:'public'},[{policyId:'public-procurement',baseUrl:url.origin,pathPrefix:'/',methods:['GET'],dataClasses:['public']}]);
 const address=auth.resolvedAddresses[0];
 return new Promise((resolve,reject)=>{
  const req=https.get(url,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000),headers:{'user-agent':'ChemMind/3 public-price-reader','accept':'application/json,text/html,text/plain'},lookup:(_host,options,cb)=>options.all?cb(null,[{address,family:isIP(address)}]):cb(null,address,isIP(address))},res=>{
   const chunks=[];let size=0;res.on('data',b=>{size+=b.length;if(size>limit)req.destroy(new Error('商品页超过大小限制'));else chunks.push(b);});res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,location:res.headers.location||null,text:Buffer.concat(chunks).toString('utf8')}));
  });req.on('error',reject);
 });
}
export function structuredProductOffers(html,url){
 const objects=[];for(const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{objects.push(JSON.parse(match[1]));}catch{}}
 const products=[];function visit(v){if(!v||typeof v!=='object')return;if(Array.isArray(v)){v.forEach(visit);return;}if([].concat(v['@type']||[]).includes('Product'))products.push(v);if(v['@graph'])visit(v['@graph']);}objects.forEach(visit);
 const rows=[];for(const p of products)for(const o of [].concat(p.offers||[])){
  const price=Number(o.price);if(o.price==null||!Number.isFinite(price)||price<0||!o.priceCurrency)continue;
  const props=Object.fromEntries([].concat(p.additionalProperty||[]).filter(x=>x?.name).map(x=>[x.name.toLowerCase(),String(x.value||'')]));
  const pack=String(props['package size']||'').match(/^\s*(\d+(?:\.\d+)?)\s*(ug|mg|g|kg|ul|ml|l|umol|mmol|mol)?\s*$/i);
  const countryCode=v=>{const text=typeof v==='string'?v:v?.identifier||v?.name;return /^[a-z]{2}$/i.test(text||'')?text.toUpperCase():'';};
  const shipping=[].concat(o.shippingDetails||[]),destinations=shipping.flatMap(s=>[].concat(s.shippingDestination||[]).map(d=>countryCode(d.addressCountry))).filter(Boolean);
  const country=countryCode(o.seller?.address?.addressCountry)||countryCode(props.country);
  // Destination evidence is distinct from supplier location; neither is inferred from the search query.
  rows.push({name:p.name||'',cas:props.cas||props['cas number']||'',smiles:props.smiles||'',supplier:o.seller?.name||new URL(url).hostname,sku:p.sku||'',price,currency:o.priceCurrency,form:props.form||'',purity:props.purity||'',concentration:props.concentration||'',amount:pack?.[1]||'',unit:props.unit||pack?.[2]||'',shipsTo:[...new Set(destinations)].join(','),country,shipping:null,tax:null,leadDays:null,date:new Date().toISOString().slice(0,10),url,status:'unverified',kind:'quote',source:{kind:'public-product-jsonld',url,observedAt:new Date().toISOString(),pageHash:priorityHash(html),rawOffer:o,productName:p.name},issue:'公开报价已提取；请核对身份、包装、配送及税运费后确认。'});
 }return rows.slice(0,30);
}
export function robotsAllows(text,pathname){
 const groups=[];let group={agents:[],disallows:[]},rules=false;
 for(const raw of text.split('\n')){const line=raw.split('#')[0].trim(),colon=line.indexOf(':');if(colon<0)continue;const key=line.slice(0,colon).trim().toLowerCase(),value=line.slice(colon+1).trim();
  if(key==='user-agent'){if(rules){groups.push(group);group={agents:[],disallows:[]};rules=false;}group.agents.push(value.toLowerCase());}
  else if(key==='disallow'||key==='allow'){rules=true;if(key==='disallow'&&value)group.disallows.push(value);}
 }
 groups.push(group);
 // Conservative: overlapping Allow exceptions are not used to bypass a restriction.
 return !groups.filter(g=>g.agents.some(a=>a==='*'||'chemmind'.startsWith(a)||'autoresearch'.startsWith(a))).some(g=>g.disallows.some(rule=>{const exact=rule.endsWith('$'),pattern=rule.replace(/\$$/,'').split('*').map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');return new RegExp('^'+pattern+(exact?'$':'')).test(pathname);}));
}
export async function fetchProductOffers(url,{signal,read=readPublicPriceUrl,onPage,extract,onModelResult,redirects=0}={}){
 const parsed=new URL(url),robots=await read(new URL('/robots.txt',parsed).href,{signal,limit:100000});
 if(robots.status!==404&&robots.status!==200)throw new Error('无法确认公开抓取规则，请上传供应商报价文件。');
 if(robots.status===200&&!robotsAllows(robots.text,parsed.pathname+parsed.search))throw new Error('供应商限制自动读取此页面，请使用报价文件。');
 const response=await read(parsed.href,{signal});
 if([301,302,303,307,308].includes(response.status)&&response.location&&redirects<3){
  const target=new URL(response.location,parsed);
  if(target.protocol!=='https:'||target.username||target.password||target.port&&target.port!=='443')throw new Error('商品跳转不是公开 HTTPS 地址');
  return fetchProductOffers(target.href,{signal,read,onPage,extract,onModelResult,redirects:redirects+1});
 }
 if(response.status!==200)throw new Error('商品页需要登录、跳转或暂不可访问，请提供最终公开链接或报价文件。');
 const page={url:parsed.href,html:response.text,observedAt:new Date().toISOString()};onPage?.(page);
 let rows=[...structuredProductOffers(response.text,parsed.href),...htmlTableOffers(response.text,parsed.href)];
 if(extract)try{const result=await extract([page],{signal});rows=mergeOffers([...rows,...result.rows]);onModelResult?.(result);}catch(e){onModelResult?.({rows:[],issues:['模型解析未完成：'+e.message],modelCalls:[]});}
 if(!rows.length)throw new Error('该页面没有可核对的商品报价或价格表；可粘贴报价内容或上传报价文件。');return rows;
}
export async function discoverSupplierOffers(candidate,settings,{signal,search=new ControlledWebResearchAdapter(),read,extract,resolveIdentity=resolveProcurementIdentity}={}){
 if(!settings.onlineQuotes)return {rows:[],attempts:[{status:'disabled',reason:'未启用公开价格查询'}]};
 if(!settings.country)return {rows:[],attempts:[{status:'missing-location',reason:'请设置实验室国家／地区'}]};
 if(candidate.cas&&!validCas(candidate.cas))throw new Error('CAS 格式或校验位不正确，请核对后查询。');
 const attempts=[],rows=[],pages=[],modelCalls=[],visited=new Set();const parentSignal=signal;
 signal=signal?AbortSignal.any([signal,AbortSignal.timeout(120000)]):AbortSignal.timeout(120000);
 const rawRead=read||readPublicPriceUrl,readCache=new Map();
 read=(url,options={})=>{
  if(!readCache.has(url))readCache.set(url,(async()=>{
   for(let i=0;i<2;i++)try{const response=await rawRead(url,options);if(i===0&&[429,502,503,504].includes(response.status)&&!options.signal?.aborted)continue;return response;}catch(e){if(i||options.signal?.aborted)throw e;}
  })());return readCache.get(url);
 };
 candidate={...candidate,name:procurementName(candidate.name)};
 if(!candidate.cas)try{candidate=await resolveIdentity(candidate,{read,signal});}catch(e){attempts.push({status:'identity-unavailable',reason:e.message});}
 // Without a verified identity, unrelated/name-only offers cannot enter scoring.
 if(!validCas(candidate.cas))return {rows:[],attempts,modelCalls,identity:null,coverage:'identity-unresolved'};
 const collect=async url=>{
  if(visited.has(url)||visited.size>=9)return;visited.add(url);
  try{const found=await fetchProductOffers(url,{signal,read,onPage:p=>{if(!pages.some(x=>x.url===p.url))pages.push(p);}}),matched=found.filter(q=>q.cas===candidate.cas);
   rows.push(...matched);attempts.push({url,status:priced(matched).length?'extracted-unverified':'no-usable-price',reason:`匹配 ${matched.length} 条记录，其中 ${priced(matched).length} 条有明确包装价格。`});
  }catch(e){attempts.push({url,status:'unavailable',reason:e.message});}
 };
 // The public CAS catalogue is an independent, robots-checked source. It does
 // not require a working general search engine or rewrite a denied product URL.
 if(settings.country==='CN'&&validCas(candidate.cas)){
  const url=`https://www.chemicalbook.com/CAS_${candidate.cas}.htm`;
  await collect(url);
  // Follow links actually present in allowed pages, checking robots for every target.
  if(!priced(rows).length)for(const link of pages.flatMap(p=>linkedPricePages(p.html,p.url)).slice(0,3)){if(signal.aborted||priced(rows).length>=3)break;await collect(link);}
 }
 if(!priced(rows).length&&candidate.identitySource&&!signal.aborted)try{
  const links=await publicVendorLinks(candidate.identitySource,{read,signal});
  for(const link of links){if(signal.aborted||priced(rows).length>=3)break;await collect(link);}
 }catch(e){attempts.push({status:'vendor-links-unavailable',reason:e.message});}
 if(!priced(rows).length)try{const result=await search.search({query:`"${candidate.cas}" ${settings.country==='CN'?'试剂 价格 包装 中国':'reagent price supplier '+settings.country} ${(settings.preferredSuppliers||[]).join(' ')}`,maximumResults:8,researcherConfirmed:true,searchCategory:'general'},{signal});
  if(!result.candidates.length)attempts.push({status:'no-search-results',reason:'本次搜索未返回商品链接；可直接读取公开商品链接或粘贴报价。'});
  const relevant=result.candidates.filter(c=>relevantPriceLink(c,candidate));
  if(relevant.length<result.candidates.length)attempts.push({status:'irrelevant-results-filtered',reason:`已排除 ${result.candidates.length-relevant.length} 个无关网页。`});
  for(const link of relevant.slice(0,5)){if(signal.aborted||priced(rows).length>=3)break;await collect(link.url);}
 }catch(e){attempts.push({status:'search-unavailable',reason:e.code==='WEB_RESEARCH_DISABLED'?'本地网页搜索未启用；仍可读取公开商品链接或粘贴报价。':e.message});}
 // A separate public property page often has a usable price table even when supplier lists are restricted.
 // Find it through search; never rewrite a denied URL to evade its access rules.
 if(!priced(rows).length&&settings.country==='CN'&&candidate.cas&&!signal.aborted)try{
  const result=await search.search({query:`"${candidate.cas}" site:chemicalbook.com/ChemicalProductProperty_CN_`,maximumResults:3,researcherConfirmed:true,searchCategory:'general'},{signal});
  const link=result.candidates.find(c=>!c.promptInjectionDetected&&/^https:\/\/www\.chemicalbook\.com\/ChemicalProductProperty_CN_[^/?]+\.htm$/i.test(c.url));
  if(link)await collect(link.url);
  else attempts.push({status:'catalog-not-found',reason:'未检索到对应公开化合物报价页，可粘贴已知商品链接直接读取。'});
 }catch(e){attempts.push({status:'catalog-unavailable',reason:e.code==='WEB_RESEARCH_DISABLED'?'本地网页搜索未启用':e.message});}
 if(extract&&pages.length&&!parentSignal?.aborted&&priced(rows).length<3)try{
  const modelSignal=parentSignal?AbortSignal.any([parentSignal,AbortSignal.timeout(90000)]):AbortSignal.timeout(90000);
  const relevant=pages.filter(p=>p.html.includes(candidate.cas)).sort((a,b)=>Number(/[¥￥]|价格/.test(b.html))-Number(/[¥￥]|价格/.test(a.html)));
  const result=await extract(relevant,{signal:modelSignal,candidate});rows.push(...result.rows.filter(q=>q.cas===candidate.cas));modelCalls.push(...result.modelCalls||[]);
  attempts.push({status:'model-extracted',reason:`模型解析提取 ${result.rows.length} 条，通过原文核验后保留；所有报价仍需规格核对。`});
  attempts.push(...(result.issues||[]).map(reason=>({status:'model-rejected',reason})));
 }catch(e){attempts.push({status:'model-unavailable',reason:'模型解析未完成，已保留规则提取结果：'+e.message});}
 // Only a verified structure-to-CAS binding can add SMILES to matched prices.
 const merged=mergeOffers(rows).map(q=>candidate.identitySource&&q.cas===candidate.cas?{...q,smiles:candidate.identitySource.smiles,source:{...q.source,identity:candidate.identitySource}}:q);
 const fx=[...(settings.fx||[])];
 for(const from of [...new Set(merged.map(q=>q.currency))].filter(c=>/^[A-Z]{3}$/.test(c)&&settings.currency&&c!==settings.currency&&!fx.some(f=>f.from===c&&f.to===settings.currency)))try{fx.push(...await fetchCurrencyRates(from,[settings.currency],{signal:parentSignal?AbortSignal.any([parentSignal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),read}));}catch(e){attempts.push({status:'fx-unavailable',reason:e.message});}
 let density=null;
 if(candidate.identitySource&&merged.some(q=>/^(?:u?ml|l)$/i.test(q.unit||'')&&!q.concentration)&&!parentSignal?.aborted){
  try{const {readVerifiedDensity,catalogueDensity}=await import('./procurement-molar.mjs');density=catalogueDensity({...candidate.identitySource,cas:candidate.cas},pages)||await readVerifiedDensity(candidate.identitySource,{read:read||readPublicPriceUrl,signal:parentSignal?AbortSignal.any([parentSignal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});if(!density)attempts.push({status:'density-unavailable',reason:'缺少唯一、室温下可核对的密度；保留原报价，体积包装暂不能换算摩尔单价。'});}catch(e){if(parentSignal?.aborted)throw e;attempts.push({status:'density-unavailable',reason:e.message});}
 }
 return {rows:merged,attempts,modelCalls,fx,density,identity:candidate.identitySource,comparison:compareSupplierOffers(merged,{...settings,fx},candidate)};
}
export async function fetchCurrencyRates(from,to,{signal,read=readPublicPriceUrl}={}){
 if(!/^[A-Z]{3}$/.test(from)||!Array.isArray(to)||to.some(c=>!/^[A-Z]{3}$/.test(c)))throw new Error('汇率币种无效。');const targets=[...new Set(to)].filter(c=>c!==from);if(!targets.length)return [];
 const url=`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${targets.join(',')}`,r=await read(url,{signal});if(r.status!==200)throw new Error('公开汇率服务暂不可用，可手动填写实际采购汇率。');const data=JSON.parse(r.text);if(data.base!==from||!/^\d{4}-\d{2}-\d{2}$/.test(data.date))throw new Error('汇率响应无效。');return targets.flatMap(to=>typeof data.rates?.[to]==='number'&&data.rates[to]>0?[{from,to,rate:data.rates[to],date:data.date,source:url}]:[]);
}
