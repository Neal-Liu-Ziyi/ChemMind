import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateSafetyAlerts,discoverSafetySources} from '../src/services/recommendation-safety.mjs';
import {normalizeAssessment} from '../src/services/recommendation-policy.mjs';
import {deriveSchemeRequirements,normalizeRequirements,normalizeLab,normalizeQuote,pricePortfolio,costDimension} from '../src/services/procurement-policy.mjs';
import {prepareCostRequirements,estimateReactionCosts,estimatedCostDimension} from '../src/services/recommendation-cost.mjs';
import {structuredProductOffers} from '../src/services/procurement-online.mjs';

const candidate={id:'C1',name:'fixture ethanol',canonicalSmiles:'CCO'};
const settings=normalizeLab({country:'CN'}),date=new Date().toISOString().slice(0,10);
const quote=patch=>normalizeQuote({name:'fixture ethanol',cas:'64-17-5',smiles:'CCO',form:'neat',purity:'99%',amount:1,unit:'g',price:100,currency:'USD',country:'CN',shipsTo:'CN',date,shipping:0,tax:0,status:'confirmed',...patch});
const need=patch=>({candidateId:'C1',name:'fixture ethanol',cas:'64-17-5',smiles:'CCO',form:'neat',purity:'99%',concentration:'',amount:.05,unit:'mmol',scopeComplete:false,...patch});

test('structural alerts give conservative burden, never turn no alert into safety approval',async()=>{
 const c={...candidate,reactants:[{name:'azide fixture',smiles:'[N-]=[N+]=NS(=O)(=O)c1ccccc1'},{name:'ethanol fixture',smiles:'CCO'}]},alert=await candidateSafetyAlerts(c);
 assert.equal(alert.score,1);assert.equal(await candidateSafetyAlerts(candidate),null);
 assert.equal((await candidateSafetyAlerts({...candidate,canonicalSmiles:'COO'})).score,1);
 assert.equal((await candidateSafetyAlerts({...candidate,canonicalSmiles:'CN=C=O'})).score,2);
 const a=normalizeAssessment(c,{},[],{safetyFallback:alert}),s=a.dimensions.find(d=>d.key==='safety');assert.equal(s.score,1);assert.equal(s.provisional,true);assert.equal(a.executionStatus,'review-required');assert.equal(a.score,null);
 const high={dimensions:[{key:'safety',score:4,basis:'direct',reason:'Synthetic unvalidated safety conclusion.',sourceIds:['S'],assumptions:[],missing:[]}]};
 assert.equal(normalizeAssessment(c,high,[{id:'S',...alert.source}],{safetyFallback:alert}).dimensions.find(d=>d.key==='safety').score,1);
 assert.equal(normalizeAssessment(c,high,[{id:'S',kind:'metadata',text:'Search result only'}]).dimensions.find(d=>d.key==='safety').score,null);
});
test('safety lookup respects local scope and only admits actually read public text',async()=>{
 let calls=0;const search={search:async()=>{calls++;return {candidates:[{url:'https://example.com/safety',title:'Fixture SDS'}]};}};
 assert.equal((await discoverSafetySources([candidate],{sourceScope:'project'},{search})).sources.length,0);assert.equal(calls,0);
 const r=await discoverSafetySources([candidate],{sourceScope:'online'},{search,read:async url=>url.endsWith('robots.txt')?{status:404,text:''}:{status:200,text:'<p>Fixture ethanol safety data. Hazard: test-only. Handling: test-only.</p>'}});
 assert.equal(calls,1);assert.equal(r.sources[0].kind,'safety-excerpt');assert.match(r.sources[0].text,/Hazard/);
 const denied=await discoverSafetySources([candidate],{sourceScope:'online'},{search,read:async()=>({status:200,text:'User-agent: *\nDisallow: /'})});assert.equal(denied.sources.length,0);
});
test('plans populate reactants, auxiliary reagents and quantities without any preexisting quotes',()=>{
 const p=(value,unit='')=>({value:String(value),unit,basis:'proposed'});
 const source={candidates:[{...candidate,reactants:[candidate,{name:'acid',smiles:'CC(=O)O'}]}],screenings:[{id:'R1',candidateId:'C1',parameters:{amount:p(.05,'mmol'),substrate1Equivalents:p(1),substrate2Equivalents:p(3),catalyst:p('4CzIPN，拟议用量'),catalystEquivalents:p(.02),base:p('2,6-二甲基吡啶'),solvent:p('乙腈'),solventVolume:p(1,'mL')}}]};
 const rows=deriveSchemeRequirements(source);assert.equal(rows.length,5);assert.deepEqual(rows.map(r=>r.amount),[.05,.15,.001,null,1]);assert.equal(rows[3].name,'2,6-二甲基吡啶');assert.equal(rows[0].source.field,'amount');assert.ok(rows.every(r=>!r.scopeComplete&&r.screeningId==='R1'));
 assert.equal(normalizeRequirements(rows,['C1'])[3].amount,null);assert.equal(pricePortfolio(['C1'],rows,[],settings).pricedLines,0);
});
test('molar to mass conversion uses exact saved molecular weight, never density or solution mass',async()=>{
 const rows=await prepareCostRequirements({requirements:[need()],quotes:[quote({})]});assert.equal(rows[0].unit,'g');assert.ok(Math.abs(rows[0].amount-.00230345)<1e-6);assert.equal(rows[0].source.conversion.originalUnit,'mmol');
 const solution=await prepareCostRequirements({requirements:[need({concentration:'1 M'})],quotes:[quote({concentration:'1 M'})]});assert.equal(solution[0].unit,'mmol');
 const volume=await prepareCostRequirements({requirements:[need({unit:'ml'})],quotes:[quote({})]});assert.equal(volume[0].unit,'ml');
});
test('no budget is needed for complete per-screening relative consumption scores',()=>{
 const make=(id,amount)=>pricePortfolio([id],[need({candidateId:id,amount,unit:'g',scopeComplete:true})],[quote({})],settings),a=make('C1',1),b=make('C2',3);
 assert.equal(a.complete,true);assert.equal(costDimension(a,null,{peerCosts:[a,b]}).score,4);assert.equal(costDimension(b,null,{peerCosts:[a,b]}).score,2);assert.equal(costDimension(a,null).score,null);
});
test('public reaction estimates feed relative scores but never make unconfirmed budgets complete',async()=>{
 const candidates=[candidate,{...candidate,id:'C2'}],requirements=[need({amount:1,unit:'g'}),need({candidateId:'C2',amount:3,unit:'g'})],q=quote({status:'unverified',shipping:null,tax:null});
 const estimates=await estimateReactionCosts(candidates,requirements,[],[{rows:[q]}],settings);
 assert.deepEqual(estimates.map(e=>e.consumptionSubtotal),[100,300]);assert.equal(estimatedCostDimension(estimates[0],estimates).score,4);assert.equal(estimatedCostDimension(estimates[1],estimates).score,2);assert.equal(estimatedCostDimension(estimates[0],estimates).provisional,true);
 assert.equal(pricePortfolio(['C1'],requirements,[q],settings).complete,false);
 assert.equal(estimatedCostDimension(estimates[0],[estimates[0]]),null);
 const none=await estimateReactionCosts(candidates,requirements,[],[],settings);assert.equal(none[0].consumptionSubtotal,null);assert.equal(estimatedCostDimension(none[0],none),null);
 for(const patch of [{country:'AU'},{shipsTo:'AU'},{currency:'CNY'},{date:'2020-01-01'},{cas:'wrong',smiles:'CO'}]){const r=await estimateReactionCosts(candidates,requirements,[],[{rows:[quote({...patch,status:'unverified'})]}],settings);assert.equal(r[0].consumptionSubtotal,null,JSON.stringify(patch));}
});
test('public JSON-LD extracts explicit packaging and destinations without inferring from country',()=>{
 const html='<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'fixture',additionalProperty:[{name:'package size',value:'25 g'}],offers:{price:12,priceCurrency:'CNY',seller:{address:{addressCountry:'CN'}},shippingDetails:{shippingDestination:{addressCountry:'CN'}}}})+'</script>';
 const q=structuredProductOffers(html,'https://example.com/product')[0];assert.equal(q.amount,'25');assert.equal(q.unit,'g');assert.equal(q.country,'CN');assert.equal(q.shipsTo,'CN');assert.equal(q.shipping,null);assert.equal(q.tax,null);assert.equal(q.status,'unverified');
});
