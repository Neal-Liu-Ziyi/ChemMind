import test from 'node:test';
import assert from 'node:assert/strict';
import {htmlTableOffers,parseQuotationText,validCas} from '../src/services/procurement-extraction.mjs';
import {fetchProductOffers,discoverSupplierOffers,relevantPriceLink,publicVendorLinks} from '../src/services/procurement-online.mjs';
import {estimateReactionCosts} from '../src/services/recommendation-cost.mjs';
import {normalizeLab,normalizeQuote,pricePortfolio} from '../src/services/procurement-policy.mjs';

const url='https://supplier.example/product';
const table='<table><tr><th>更新日期</th><th>产品编号</th><th>产品名称</th><th>CAS编号</th><th>包装</th><th>价格</th></tr><tr><td>2026/10/20</td><td>A1</td><td>苯胺<br>Aniline</td><td>62-53-3</td><td>500ML</td><td>68元</td></tr><tr><td>2026/10/20</td><td>A2</td><td>其他试剂</td><td>64-17-5</td><td>25g</td><td>询价</td></tr></table>';
test('HTML price tables keep SKU packaging provenance and missing specifications',()=>{
 const rows=htmlTableOffers('<table><tr><td>'+table+'</td></tr></table>',url);
 assert.equal(rows.length,2);assert.equal(rows[0].cas,'62-53-3');assert.equal(rows[0].amount,'500');assert.equal(rows[0].unit,'ml');assert.equal(rows[0].price,68);assert.equal(rows[0].currency,'CNY');assert.equal(rows[0].date,'2026-10-20');assert.equal(rows[0].supplier,'');assert.equal(rows[0].shipsTo,'');assert.equal(rows[0].source.url,url);assert.match(rows[0].issue,/纯度/);assert.equal(rows[1].price,null);
});
test('paste supports copied tables and labelled multiple offers without guessing unit-price basis',()=>{
 const r=parseQuotationText('名称\tCAS\t包装\t价格\n苯胺\t62-53-3\t500ml\t68元');assert.equal(r.rows[0].price,68);
 const b=parseQuotationText('CAS：62-53-3\n包装：200kg\n价格：12元/kg\n\nCAS：62-53-3\n包装：25g\n价格：询价');assert.equal(b.rows.length,2);assert.ok(b.rows.every(q=>q.price===null));assert.match(b.rows[0].issue,/计价方式/);
 assert.throws(()=>parseQuotationText('没有报价字段'),/没有识别/);assert.throws(()=>parseQuotationText('x'.repeat(100001)),/最多/);
 const conflict=parseQuotationText('CAS：62-53-3\n价格：USD 12\n币种：CNY');assert.equal(conflict.rows[0].price,null);
});
test('solutions remain distinct and are excluded from unspecified reagent costs',async()=>{
 const r=parseQuotationText('名称：苯胺标准溶液\nCAS：62-53-3\n包装：20ml\n价格：113元\n浓度：6ug/mL\n纯度：标准品\n发货国家：CN\n配送地区：CN');
 assert.equal(r.rows[0].form,'solution');const costs=await estimateReactionCosts([{id:'C1'}],[{candidateId:'C1',name:'苯胺',cas:'62-53-3',amount:1,unit:'ml'}],[],[{rows:r.rows}],normalizeLab({country:'CN',currency:'CNY'}));assert.equal(costs[0].consumptionSubtotal,null);
});
test('copied supplier card preserves explicit purity, SKU, package and price including wrapped purity',()=>{
 const r=parseQuotationText('生工生物工程(上海)股份有限公司\n中文名称： 苯胺\n英文名称： Aniline\nCAS： 62-53-3\n其他信息： 品牌：Sangon | 产品编号： A602106 | 纯度： ≥99.\n5% | 分子量：93.13\n¥ 80.0 specificationFormatter("500 ML")');
 assert.equal(r.rows.length,1);const q=r.rows[0];assert.equal(q.name,'苯胺');assert.equal(q.sku,'A602106');assert.equal(q.purity,'≥99.5%');assert.equal(q.amount,'500');assert.equal(q.unit,'ml');assert.equal(q.price,80);assert.equal(q.currency,'CNY');assert.equal(q.supplier,'生工生物工程(上海)股份有限公司');assert.equal(q.form,'');
});
test('CAS query checks checksum and excludes mismatched and identityless offers',async()=>{
 assert.equal(validCas('62-53-3'),true);assert.equal(validCas('62-53-4'),false);
 const settings={onlineQuotes:true,country:'CN',preferredSuppliers:[]},search={search:async()=>({candidates:[{url}]})},read=async u=>({status:200,text:u.endsWith('robots.txt')?'User-agent: *':table});
 const r=await discoverSupplierOffers({cas:'62-53-3'},settings,{search,read});assert.equal(r.rows.length,1);assert.equal(r.rows[0].cas,'62-53-3');assert.match(r.attempts[0].url,/CAS_62-53-3/);
 await assert.rejects(discoverSupplierOffers({cas:'62-53-4'},settings,{search,read}),/校验/);
});
test('robots restriction never fetches a forbidden target; allowed tables work',async()=>{
 const urls=[];await assert.rejects(fetchProductOffers(url,{read:async u=>{urls.push(u);return {status:200,text:'User-agent: *\nDisallow: /product'};}}),/限制/);assert.equal(urls.length,1);
 assert.equal((await fetchProductOffers(url,{read:async u=>({status:200,text:u.endsWith('robots.txt')?'User-agent: *':table})})).length,2);
});
test('CN fallback independently discovers an allowed property page and fetches it anew for each lookup',async()=>{
 let pageReads=0;const property='https://www.chemicalbook.com/ChemicalProductProperty_CN_CB7169544.htm';
 const search={search:async ({query})=>({candidates:query.includes('site:')?[{url:property}]:[]})};
 const read=async u=>{if(u.endsWith('robots.txt'))return {status:200,text:'User-agent: *\nDisallow: /productlist.aspx'};if(u.includes('/CAS_'))return {status:404,text:''};pageReads++;return {status:200,text:table};};
 for(let i=0;i<2;i++){const r=await discoverSupplierOffers({cas:'62-53-3'},{onlineQuotes:true,country:'CN'},{search,read});assert.equal(r.rows[0].price,68);}
 assert.equal(pageReads,2);
});
test('confirmed pasted quote feeds consumption and rounded package purchase cost',()=>{
 const r=parseQuotationText('名称：苯胺\nCAS：62-53-3\n包装：500ml\n价格：68元\n纯度：99%\n形态：neat\n供应商：fixture\n发货国家：CN\n配送地区：CN');
 const q=normalizeQuote({...r.rows[0],status:'confirmed',shipping:0,tax:0},{source:r.rows[0].source});
 const costs=pricePortfolio(['C1'],[{candidateId:'C1',cas:'62-53-3',form:'neat',purity:'99%',concentration:'',amount:10,unit:'ml',scopeComplete:true}],[q],normalizeLab({country:'CN',currency:'CNY'}));
 assert.equal(costs.complete,true);assert.equal(costs.consumptionTotal,1.36);assert.equal(costs.purchaseTotal,68);
});
test('inquiry-only catalog does not stop discovery and unrelated results never get fetched',async()=>{
 const seen=[],good='https://supplier.example/aniline-62-53-3';
 const r=await discoverSupplierOffers({cas:'62-53-3'},{onlineQuotes:true,country:'CN'},{search:{search:async()=>({candidates:[{url:'https://travel.example/tours',title:'travel'},{url:good,title:'Aniline 62-53-3 price'}]})},read:async u=>{seen.push(u);return {status:200,text:u.endsWith('robots.txt')?'User-agent: *':u.includes('/CAS_')?table.replace('68元','询价'):table};}});
 assert.ok(r.rows.some(q=>q.price===68));assert.ok(!seen.some(u=>u.includes('travel.example')));assert.ok(r.attempts.some(a=>a.status==='irrelevant-results-filtered'));
 assert.equal(relevantPriceLink({url:'https://unrelated.example/x',title:'other'}, {cas:'62-53-3'}),false);
});
test('vendor crosslinks require matching CID and use distinct HTTPS suppliers only',async()=>{
 const links=await publicVendorLinks({cid:7969,smiles:'Sc1ccccc1'},{read:async()=>({status:200,text:JSON.stringify({InformationList:{Information:[{CID:1,SBURL:['https://www.macklin.cn/wrong']},{CID:7969,SBURL:['http://www.molcore.com/insecure','https://www.molcore.com/product/1','https://www.molcore.com/product/2','https://unrelated.example/','https://www.musechem.com/product/1']}]}})})});
 assert.deepEqual(links,['https://www.molcore.com/product/1','https://www.musechem.com/product/1']);
});
test('product redirects recheck target robots and retain the final source URL',async()=>{
 const read=async u=>u.endsWith('/robots.txt')?{status:200,text:'User-agent: *'}:u.endsWith('/old')?{status:301,location:'/new',text:''}:{status:200,text:table};
 const rows=await fetchProductOffers('https://supplier.example/old',{read});assert.equal(rows[0].url,'https://supplier.example/new');
 const visited=[];await assert.rejects(fetchProductOffers('https://supplier.example/old',{read:async u=>{visited.push(u);return u.endsWith('/robots.txt')?{status:200,text:'User-agent: *\nDisallow: /new'}:read(u);}}),/限制/);assert.ok(!visited.includes('https://supplier.example/new'));
});
