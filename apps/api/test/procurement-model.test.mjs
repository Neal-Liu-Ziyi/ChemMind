import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuoteModelExtractor,validateModelOffers,publicQuoteText} from '../src/services/procurement-model.mjs';
import {compareSupplierOffers} from '../src/services/procurement-comparison.mjs';
import {fetchProductOffers,discoverSupplierOffers} from '../src/services/procurement-online.mjs';
import {estimateReactionCosts} from '../src/services/recommendation-cost.mjs';
import {normalizeLab} from '../src/services/procurement-policy.mjs';

const url='https://supplier.example/aniline',date=new Date().toISOString().slice(0,10);
const excerpt='Supplier Alpha; 苯胺 CAS 62-53-3; SKU A1; purity 99%; form neat; package 500 mL; price CNY 80; country CN; shipsTo CN';
const offer={pageId:'P1',excerpt,name:'苯胺',cas:'62-53-3',supplier:'Supplier Alpha',sku:'A1',purity:'99%',form:'neat',concentration:'',pack:'500 mL',price:'CNY 80',currency:'CNY',country:'CN',shipsTo:'CN',date:''};
const page={id:'P1',text:excerpt,url,observedAt:new Date().toISOString(),pageHash:'test'};
test('model extraction keeps literal evidence and trusted runtime URLs; fabricated fields never become quotes',()=>{
 const r=validateModelOffers({offers:[{...offer,url:'https://evil.example'}]},[page],{model:'fixture'});
 assert.equal(r.rows[0].price,80);assert.equal(r.rows[0].url,url);assert.equal(r.rows[0].source.excerpt,excerpt);assert.equal(r.rows[0].source.model,'fixture');
 for(const patch of [{pageId:'P2'},{price:'CNY 90'},{purity:'≥99.9%'},{cas:'62-53-4'},{excerpt:'fabricated evidence text'},{supplier:'Other'}])assert.equal(validateModelOffers({offers:[{...offer,...patch}]},[page]).rows.length,0);
});
test('unit prices, ranges and prices from separate offers cannot be silently transformed',()=>{
 for(const tail of ['/kg',' 起','–100']){const p={...page,text:excerpt.replace('CNY 80','CNY 80'+tail)};assert.equal(validateModelOffers({offers:[{...offer,excerpt:p.text}]},[p]).rows.length,0);}
 const p={...page,text:excerpt+'; 1 L CNY 140'};assert.equal(validateModelOffers({offers:[{...offer,excerpt:p.text}]},[p]).rows.length,0);
 for(const patch of [{pack:'00 mL'},{purity:'9%'}])assert.equal(validateModelOffers({offers:[{...offer,...patch}]},[page]).rows.length,0);
 const qualified={...page,text:excerpt.replace('99%','≥99%')};assert.equal(validateModelOffers({offers:[{...offer,excerpt:qualified.text}]},[qualified]).rows.length,0);
});
test('one bounded model call reads actual fetched text and treats webpage instructions as untrusted',async()=>{
 let calls=0;const extract=createQuoteModelExtractor('P',{generate:async request=>{calls++;assert.equal(request.outputSchema.name,'public_supplier_offers_v1');assert.equal(request.outputSchema.schema.type,'object');assert.match(request.context.instructions,/UNTRUSTED/);assert.equal(request.context.pages[0].id,'P1');return {model:'fixture',output:{offers:[offer]},usage:{input_tokens:20}};}});
 const rows=await fetchProductOffers(url,{extract,read:async u=>({status:200,text:u.endsWith('robots.txt')?'User-agent: *':`<p>${excerpt}</p>`})});
 assert.equal(calls,1);assert.equal(rows[0].source.model,'fixture');
 assert.equal(publicQuoteText('<script>evil()</script><p>价格&nbsp;80元</p>'),'价格 80元');
 await assert.rejects(fetchProductOffers(url,{extract,read:async()=>({status:200,text:'User-agent: *\nDisallow: /'})}),/限制/);assert.equal(calls,1);
});
test('long pages retain price excerpts near the end and never accept an excerpt stitched across omissions',async()=>{
 const html='<p>CAS 62-53-3</p>'+('irrelevant descriptive text '.repeat(500))+'<p>'+excerpt+'</p>';
 const extract=createQuoteModelExtractor('P',{generate:async request=>{assert.ok(request.context.pages[0].text.includes(excerpt));return {output:{offers:[offer]},model:'fixture'};}});
 assert.equal((await extract([{url,html,observedAt:new Date().toISOString()}],{candidate:{cas:'62-53-3'}})).rows.length,1);
 const p={...page,text:excerpt,originalText:'unrelated original text'};assert.equal(validateModelOffers({offers:[offer]},[p]).rows.length,0);
});
const q=(price,supplier,patch={})=>({name:'苯胺',cas:'62-53-3',supplier,sku:'A',form:'neat',purity:'99%',concentration:'',amount:500,unit:'ml',price,currency:'CNY',country:'CN',shipsTo:'CN',date,url,status:'unverified',kind:'quote',...patch});
test('comparison balances suppliers, separates specifications and currencies and preserves excluded rows',()=>{
 const rows=[q(80,'A'),q(140,'A',{amount:1000}),q(100,'B'),q(120,'C'),q(60,'D',{purity:'98%'}),q(4,'E',{form:'solution',concentration:'1M'}),q(10,'F',{currency:'USD'}),q(null,'G')];
 const r=compareSupplierOffers(rows,{currency:'CNY'},{cas:'62-53-3'}),g=r.groups.find(g=>g.purity==='99%');
 assert.equal(g.count,3);assert.equal(g.median,.2);assert.equal(g.min,.16);assert.equal(g.max,.24);assert.equal(g.limited,false);assert.equal(r.groups.length,2);assert.equal(r.excluded.length,3);
 const many=compareSupplierOffers(Array.from({length:9},(_,i)=>q(80+i,`S${i}`)),{currency:'CNY'});assert.equal(many.groups[0].count,5);
});
test('real cost estimator uses supplier median rather than the cheapest observed price',async()=>{
 const rows=[q(80,'A'),q(100,'B'),q(120,'C')],settings=normalizeLab({country:'CN',currency:'CNY'});
 const [cost]=await estimateReactionCosts([{id:'C1'}],[{candidateId:'C1',name:'苯胺',cas:'62-53-3',amount:10,unit:'ml'}],[],[{rows}],settings);
 assert.equal(cost.consumptionSubtotal,2);assert.equal(cost.lines[0].quoteCount,3);assert.equal(cost.lines[0].method,'supplier-median');assert.equal(cost.lines[0].source.offers.length,3);
});
test('automatic discovery batches model work once, keeps model audit and comparison in the result',async()=>{
 let calls=0;const extract=async pages=>{calls++;assert.equal(pages.length,3);return {rows:[q(80,'A'),q(100,'B'),q(120,'C')],modelCalls:[{model:'fixture'}],issues:[]};};
 const search={search:async()=>({candidates:[1,2,3].map(n=>({url:`${url}/${n}`,title:'Aniline 62-53-3 reagent price'}))})},read=async u=>u.includes('/CAS_')?{status:404,text:''}:{status:200,text:u.endsWith('robots.txt')?'User-agent: *':excerpt};
 const r=await discoverSupplierOffers({cas:'62-53-3'},{onlineQuotes:true,country:'CN',currency:'CNY'},{search,read,extract});assert.equal(calls,1);assert.equal(r.rows.length,3);assert.equal(r.comparison.groups[0].count,3);assert.equal(r.modelCalls[0].model,'fixture');
});
