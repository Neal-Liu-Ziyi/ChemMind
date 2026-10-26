import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIORITY_DIMENSIONS,normalizeAssessment,selectPriorityPortfolio,validateWeights,recommendationCsv,mergePriorityCandidates} from '../src/services/recommendation-policy.mjs';
import {normalizeLab,normalizeQuote,normalizeRequirements,pricePortfolio,costDimension,money,deriveSchemeRequirements} from '../src/services/procurement-policy.mjs';
import {structuredProductOffers,fetchProductOffers,readPublicPriceUrl,fetchCurrencyRates,robotsAllows} from '../src/services/procurement-online.mjs';
import {recommendationChatSettings,handleRecommendationChat} from '../src/services/recommendation-chat.mjs';
import {recommendationEvaluation,observationCsv} from '../src/services/recommendation-evaluation.mjs';

const candidate={id:'C1',name:'Synthetic fixture',canonicalSmiles:'CCO',categoryId:'alcohols',verification:{structure:'parsed'}};
const source={id:'S1',text:'Synthetic fixture only; this is not chemical evidence.'};
const draft=score=>({dimensions:PRIORITY_DIMENSIONS.filter(x=>x.key!=='cost').map(x=>({key:x.key,score,basis:'direct',reason:'A test-only evidence explanation.',sourceIds:['S1'],assumptions:[],missing:[]}))});
const cost={key:'cost',score:4,basis:'rule',sources:[],assumptions:['budget'],missing:[]};
const lab=normalizeLab({country:'AU',currency:'USD',budget:100});
const date=new Date().toISOString().slice(0,10);
const quote=patch=>normalizeQuote({name:'ethanol fixture',cas:'64-17-5',form:'neat',purity:'99%',amount:5,unit:'g',price:10,currency:'USD',country:'AU',shipsTo:'AU',date,shipping:2,tax:1,status:'confirmed',...patch});
const need=(id,amount=4)=>({candidateId:id,name:'ethanol fixture',cas:'64-17-5',form:'neat',purity:'99%',concentration:'',amount,unit:'g',scopeComplete:true});

test('six dimensions preserve zero and missing intervals without renormalizing',()=>{
 const a=normalizeAssessment(candidate,draft(4),[source],{cost});assert.equal(a.score,100);assert.deepEqual(a.range,[100,100]);
 const partial=normalizeAssessment(candidate,draft(4),[source]);assert.equal(partial.score,null);assert.deepEqual(partial.range,[95,100]);
 const zero=normalizeAssessment(candidate,draft(0),[source],{cost});assert.equal(zero.score,5);assert.equal(zero.status,'excluded');
 assert.throws(()=>validateWeights({evidence:1}),/六项/);
});
test('cross-class observations retain a valid primary class and all provenance',()=>{
 const observations=[{...candidate,categoryId:'acid',disposition:'excluded',evidence:[{quote:'class mismatch'}]},{...candidate,disposition:'candidate',evidence:[{quote:'fits alcohol'}]}];
 const merged=mergePriorityCandidates(observations);assert.equal(merged.length,1);assert.equal(merged[0].categoryId,'alcohols');assert.equal(merged[0].disposition,'candidate');assert.equal(merged[0].evidence.length,2);assert.equal(observations[1].evidence.length,1);
 const unknown=normalizeAssessment(candidate,{},[]);assert.equal(selectPriorityPortfolio([unknown]).actualCount,0);
});
test('fabricated source IDs and unsupported estimates cannot create valid scores',()=>{
 const d=draft(4);d.dimensions[0].sourceIds=['absent'];d.dimensions[1].basis='analogy';
 const a=normalizeAssessment(candidate,d,[source],{cost});assert.equal(a.dimensions[0].score,null);assert.equal(a.dimensions[1].score,null);
 d.dimensions[1].assumptions=['Same functional group, unverified applicability'];assert.equal(normalizeAssessment(candidate,d,[source],{cost}).dimensions[1].score,4);
 assert.equal(normalizeAssessment(candidate,d,[{...source,available:false}],{cost}).dimensions.find(x=>x.key==='safety').score,null);
});
test('hard conflicts cannot be compensated; portfolio uses diversity and aggregate budget',()=>{
 const items=[normalizeAssessment(candidate,draft(3),[source],{cost}),normalizeAssessment({...candidate,id:'C2',categoryId:'acid'},draft(3),[source],{cost}),normalizeAssessment({...candidate,id:'C3'},{...draft(4),hardConflict:true,conflictReason:'Explicit fixture constraint'},[source],{cost})];
 const result=selectPriorityPortfolio(items,{count:3});assert.deepEqual(result.selectedIds,['C1','C2']);assert.equal(result.decisions.find(d=>d.candidateId==='C3').selected,false);
 const bounded=selectPriorityPortfolio(items,{count:2,budget:15,costForSelection:selection=>({complete:true,purchaseTotal:selection.length*10})});assert.equal(bounded.actualCount,1);
 const unknown=selectPriorityPortfolio(items,{budget:100,costForSelection:()=>({complete:false,purchaseTotal:0})});assert.equal(unknown.actualCount,0);
});
test('shared stock is counted once, unit conversion and whole packs are exact',()=>{
 const stock=quote({kind:'inventory',amount:2000,unit:'mg',price:4}),offer=quote({});
 const result=pricePortfolio(['C1','C2'],[need('C1'),need('C2')],[stock,offer],lab);
 assert.equal(result.complete,true);assert.equal(result.lines.length,1);assert.equal(result.lines[0].stockUsed,2);assert.equal(result.lines[0].packages,2);assert.equal(result.purchaseTotal,23);assert.equal(result.consumptionTotal,16);
 assert.equal(costDimension(result,100).score,3);
});
test('currency conversion preserves economic score and original offer',()=>{
 const settings=normalizeLab({...lab,currency:'CNY',budget:700,fx:[{from:'USD',to:'CNY',rate:7,date,source:'fixture rate'}]});
 const a=pricePortfolio(['C1'],[need('C1')],[quote({})],lab),b=pricePortfolio(['C1'],[need('C1')],[quote({})],settings);
 assert.equal(b.purchaseTotal,a.purchaseTotal*7);assert.equal(costDimension(a,lab.budget).score,costDimension(b,settings.budget).score);assert.equal(b.lines[0].quote.currency,'USD');assert.equal(money(7,'CNY','USD',settings.fx).value,1);
});
test('unpriced inventory is not free consumption; unknown fees are not zero',()=>{
 const stocked=pricePortfolio(['C1'],[need('C1')],[quote({kind:'inventory',price:''})],lab);assert.equal(stocked.purchaseTotal,0);assert.equal(stocked.consumptionTotal,null);
 const unknown=pricePortfolio(['C1'],[need('C1')],[quote({shipping:null})],lab);assert.equal(unknown.complete,false);assert.equal(costDimension(unknown,100).score,null);
 const preferred=pricePortfolio(['C1'],[need('C1')],[quote({shipping:null,price:1}),quote({sku:'complete',price:20})],lab);assert.equal(preferred.complete,true);assert.equal(preferred.purchaseTotal,23);
 assert.equal(pricePortfolio(['C1'],[],[],lab).consumptionTotal,null);
});
test('location, lead time, freshness and chemical specification mismatches stay unresolved',()=>{
 for(const patch of [{shipsTo:'CN'},{country:'CN'},{form:'salt'},{purity:'95%'},{unit:'ml'},{date:'2020-01-01'}])assert.equal(pricePortfolio(['C1'],[need('C1')],[quote(patch)],lab).complete,false,JSON.stringify(patch));
 assert.equal(pricePortfolio(['C1'],[need('C1')],[quote({leadDays:10})],{...lab,maxLeadDays:3}).complete,false);
 assert.throws(()=>normalizeRequirements([need('foreign')],['C1']),/本轮候选/);assert.throws(()=>normalizeRequirements([need('C1',0)],['C1']),/大于 0/);
});
test('inventory keys ignore upload timestamp but distinguish physical lots',()=>{
 const a=quote({kind:'inventory'}),b=normalizeQuote(a,{source:{reviewedAt:'later'}});assert.equal(a.id,b.id);
 assert.notEqual(a.stockKey,quote({kind:'inventory',lot:'batch2'}).stockKey);
});
test('scheme scale initializes only an exact specification, never claims a full bill of materials',()=>{
 const source={candidates:[{...candidate,cas:'64-17-5'}],screenings:[{candidateId:'C1',parameters:{scale:{value:'0.5',unit:'mmol',basis:'proposed'}}}]};
 const rows=deriveSchemeRequirements(source,[quote({})]);assert.equal(rows[0].amount,.5);assert.equal(rows[0].scopeComplete,false);
 const ambiguous=deriveSchemeRequirements(source,[quote({}),quote({form:'salt'})]);assert.equal(ambiguous.length,1);assert.equal(ambiguous[0].form,'');assert.equal(ambiguous[0].amount,.5);assert.equal(ambiguous[0].scopeComplete,false);
});
test('regional public prices remain unverified and absent prices are never fabricated',async()=>{
 assert.equal(robotsAllows('User-agent: *\nUser-agent: Other\nDisallow: *','/product'),false);
 assert.equal(robotsAllows('User-agent: *\nDisallow: /private/*','/public'),true);
 const html='<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'fixture',offers:{price:'12',priceCurrency:'USD'}})+'</script>';
 const rows=structuredProductOffers(html,'https://example.com/product');assert.equal(rows[0].price,12);assert.equal(rows[0].status,'unverified');assert.equal(rows[0].form,'');
 assert.deepEqual(structuredProductOffers('Login to view price','https://example.com'),[]);
 await assert.rejects(fetchProductOffers('https://example.com/private/product',{read:async()=>({status:200,text:'User-agent: *\nDisallow: /private/'})}),/限制/);
 const r=await fetchProductOffers('https://example.com/product',{read:async url=>url.endsWith('robots.txt')?{status:404,text:''}:{status:200,text:html}});assert.equal(r.length,1);
 await assert.rejects(readPublicPriceUrl('http://127.0.0.1'),/HTTPS/);await assert.rejects(readPublicPriceUrl('https://127.0.0.1'),/forbidden/);
});
test('FX provenance is retained; missing or malformed response is rejected',async()=>{
 const rows=await fetchCurrencyRates('USD',['USD','CNY'],{read:async()=>({status:200,text:JSON.stringify({base:'USD',date,rates:{CNY:7}})})});assert.equal(rows[0].source,'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY');assert.equal(rows[0].date,date);
 await assert.rejects(fetchCurrencyRates('USD',['CNY'],{read:async()=>({status:200,text:'{}'})}),/无效/);
});
test('chat applies only supplied preferences and preserves budget value across currency switches',async()=>{
 const settings=normalizeLab({...lab,fx:[{from:'USD',to:'CNY',rate:7,date,source:'fixture'}]});assert.equal(recommendationChatSettings(settings,{currency:'CNY'}).budget,700);assert.equal(recommendationChatSettings(settings,{count:7}).country,'AU');assert.throws(()=>recommendationChatSettings(lab,{currency:'CNY'}),/汇率/);
 let submitted;
 const result=await handleRecommendationChat({id:'J',projectId:'P',message:'推荐7个，预算500美元'},{action:'assess',origin:'exploration',intentQuote:'推荐7个',count:7,budget:500,currency:'USD'},{exploration:{id:'E',status:'completed'},localOnly:true,repo:{recommendationHistory:async()=>[],procurementSettings:async()=>({settings:lab}),enqueueRecommendation:async(...args)=>{submitted=args;return {id:'R'};}}});
 assert.equal(result.substrateExplorationId,'E');assert.equal(submitted[3].settings.selectionCount,7);assert.equal(submitted[3].localOnly,true);assert.equal(submitted[3].requestKey,'chat:J');
});
test('evaluation keeps failures and untested candidates; exports neutralize spreadsheet formulas',()=>{
 const run={id:'R',result:{assessments:[normalizeAssessment({...candidate,name:'=HYPERLINK("test")'},draft(4),[source],{cost})],portfolio:{selectedIds:['C1']}},freeze:{id:'F',recording_mode:'prospective'},observations:[{candidate_id:'C1',observation:{experimentId:'=bad',status:'failed',method:'NMR',unit:'%',actualCost:null}}]};
 const evaluation=recommendationEvaluation(run);assert.equal(evaluation.testedSelected,1);assert.equal(evaluation.measurementGroups[0].failed,1);assert.equal(evaluation.measurementGroups[0].missingCosts,1);assert.match(recommendationCsv(run),/'=HYPERLINK/);assert.match(observationCsv(run),/'=bad/);
});
