import {priorityHash} from './recommendation-policy.mjs';

export function validCas(value){
 const v=String(value||'').trim();if(!/^\d{2,7}-\d{2}-\d$/.test(v))return false;
 const digits=v.replaceAll('-','');return [...digits.slice(0,-1)].reverse().reduce((n,d,i)=>n+Number(d)*(i+1),0)%10===Number(digits.at(-1));
}
const headers={name:['名称','产品名称','化合物','name','product'],cas:['cas','cas号','cas编号','casnumber'],supplier:['供应商','厂家','supplier'],sku:['货号','产品编号','sku'],purity:['纯度','purity'],form:['形态','盐型','form'],concentration:['浓度','concentration'],pack:['包装','规格','包装规格','packsize','package','packaging'],amount:['包装量','数量','amount'],unit:['单位','unit'],price:['价格','单价','报价','price'],currency:['币种','currency'],date:['更新日期','报价日期','日期','date'],country:['发货国家','country'],shipsTo:['配送地区','可配送国家','shipsto']};
const key=value=>Object.keys(headers).find(k=>headers[k].includes(String(value).trim().toLowerCase().replace(/[\s：:]/g,'')));
const clean=v=>String(v||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,' ').replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{const c=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return c<=0x10ffff?String.fromCodePoint(c):'';}).replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();

export function extractedOffer(raw,source){
 const row={name:'',cas:'',supplier:'',sku:'',form:'',purity:'',concentration:'',amount:'',unit:'',price:null,currency:'',country:'',shipsTo:'',date:'',shipping:null,tax:null,leadDays:null,...raw,kind:'quote',status:'unverified',url:source.url||'',source};
 const notes=[];const pack=String(raw.pack||'').match(/^\s*(\d+(?:\.\d+)?)\s*(ug|μg|µg|mg|g|kg|ul|μl|µl|ml|l|mmol|mol)\s*$/i);
 if(pack){row.amount=pack[1];row.unit=pack[2].toLowerCase().replace(/[μµ]/g,'u');}
 // Only an entire price cell is parsed. Ranges, per-unit prices and mixed package/price text need review.
 const price=String(raw.price??'').trim().match(/^(?:(CNY|RMB|USD|EUR|GBP|AUD|人民币|￥|¥|€|£)\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(元|CNY|RMB|USD|EUR|GBP|AUD)?$/i);
 const currency=s=>({RMB:'CNY','人民币':'CNY','￥':'CNY','¥':'CNY','元':'CNY','€':'EUR','£':'GBP'}[s]||s||'').toUpperCase();
 if(price){row.price=Number(price[2].replaceAll(',',''));row.currency=currency(raw.currency||price[1]||price[3]);if(new Set([raw.currency,price[1],price[3]].filter(Boolean).map(currency)).size>1){row.price=null;notes.push('币种冲突');}}
 else {row.price=null;notes.push(/询价|面议|contact|inquiry/i.test(String(raw.price))?'需向供应商询价':'价格计价方式不明确，请核对整包装价格');}
 if(!row.currency)notes.push('缺少明确币种');
 if(!validCas(row.cas))notes.push('CAS 缺失或校验未通过');
 if(!row.amount||!row.unit)notes.push('缺少单包装量和单位');
 if(row.concentration||/标准溶液|标准品溶液|standard solution|\d\s*(?:μg|µg|ug|mg|g)\s*\/\s*(?:ml|l)/i.test([row.name,row.purity,raw.pack].join(' '))){row.form=row.form||'solution';notes.push('溶液／标准样品，不能直接作为纯试剂计价');if(!row.concentration)notes.push('浓度需补充');}
 for(const [field,label] of [['form','形态／盐型'],['purity','纯度'],['supplier','供应商'],['country','发货国家'],['shipsTo','配送地区']])if(!row[field])notes.push(`缺少${label}`);
 row.date=String(row.date).replaceAll('/','-');if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)){row.date=new Date().toISOString().slice(0,10);notes.push('日期为本次读取日期，供应商报价有效期需核对');}
 row.issue=notes.length?notes.join('；'):'已提取，请核对规格、税运费后确认';return row;
}
function tableRows(cells,source){
 const index=cells.findIndex(r=>r.some(c=>key(c)==='price')&&r.some(c=>['cas','name','sku'].includes(key(c))));if(index<0)return [];
 const keys=cells[index].map(key);
 return cells.slice(index+1).filter(r=>r.some(Boolean)).map((values,i)=>extractedOffer(Object.fromEntries(keys.flatMap((k,j)=>k?[[k,values[j]||'']]:[])),{...source,row:index+i+2,rawCells:values}));
}
function supplierCard(block){
 const text=block.replace(/(\d)\.\s+(\d)/g,'$1.$2'),flat=text.replace(/\s+/g,' '),fields={};
 for(const [key,pattern] of Object.entries({name:/(?:中文名称|产品名称)\s*[:：]\s*(.*?)(?=\s*(?:英文名称|CAS|其他信息)\s*[:：]|$)/i,cas:/\bCAS\s*[:：]\s*(\d{2,7}-\d{2}-\d)\b/i,sku:/(?:产品编号|货号)\s*[:：]\s*([^|\s]+)/i,purity:/(?:纯度)\s*[:：]\s*([^|]+?)(?=\s*(?:\||分子量\s*[:：]|[¥￥])|$)/i})){
  const m=flat.match(pattern);if(m)fields[key]=m[1].trim();
 }
 const supplier=text.split(/\n/).map(s=>s.trim()).find(s=>/公司/.test(s)&&!/公司网址|联系电话|[:：]/.test(s));
 if(supplier)fields.supplier=supplier.replace(/(?:立即订购|展开|展合).*$/,'').trim();
 const prices=[...flat.matchAll(/([¥￥]\s*\d+(?:\.\d+)?)/g)],packs=[...flat.matchAll(/specificationFormatter\(\s*["'](\d+(?:\.\d+)?\s*(?:mg|g|kg|ml|l))["']\s*\)/gi)];
 if(prices.length===1)fields.price=prices[0][1];
 if(packs.length===1)fields.pack=packs[0][1];
 // Copying normally rendered cards also gives an adjacent price/package pair.
 if(prices.length===1&&!fields.pack){const pair=flat.match(/[¥￥]\s*\d+(?:\.\d+)?\s+(\d+(?:\.\d+)?\s*(?:mg|g|kg|ml|l))\b/i);if(pair)fields.pack=pair[1];}
 return fields;
}
export function htmlTableOffers(html,url){
 const rows=[];for(const [i,m] of [...html.matchAll(/<table\b[^>]*>((?:(?!<table\b)[\s\S])*?)<\/table>/gi)].entries()){
  const cells=[...m[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>clean(c[1])));
  rows.push(...tableRows(cells,{kind:'public-price-table',url,table:i+1,observedAt:new Date().toISOString(),pageHash:priorityHash(html)}));
 }return rows.slice(0,100);
}
export function parseQuotationText(text,{url=''}={}){
 if(typeof text!=='string'||!text.trim()||text.length>100000)throw new Error('请粘贴报价内容（最多 100,000 字符）。');
 if(url&&(!/^https:\/\//i.test(url)||new URL(url).username||new URL(url).password))throw new Error('来源请使用公开 HTTPS 链接。');
 const source={kind:'pasted-quotation',url,observedAt:new Date().toISOString(),textHash:priorityHash(text)};
 let rows=tableRows(text.trim().split(/\r?\n/).map(r=>r.split('\t').map(v=>v.trim())),source);
 if(!rows.length){
  rows=text.trim().split(/\n\s*\n/).flatMap((block,i)=>{
   const fields=supplierCard(block);for(const line of block.split(/\r?\n/)){const m=line.match(/^\s*([^:：]+)[:：]\s*(.+)$/);if(m&&key(m[1]))fields[key(m[1])]=m[2].trim();}
   return Object.keys(fields).length? [extractedOffer(fields,{...source,block:i+1,rawText:block})]:[];
  });
 }
 if(!rows.length)throw new Error('没有识别到报价字段。可复制网页／Excel 的报价表格，或使用“CAS：…、包装：…、价格：…”逐行粘贴。');
 if(rows.length>200)throw new Error('一次最多解析 200 条报价，请分批粘贴。');
 return {rows,errors:rows.map((r,i)=>`第 ${i+1} 行：${r.issue}`),requiresReview:true,origin:'pasted-quotation'};
}
