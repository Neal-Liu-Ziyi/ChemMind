import test from 'node:test';
import assert from 'node:assert/strict';
import {CONTINUOUS_VERSION,CONTINUOUS_DIMENSIONS,normalizeContinuousAssessment} from '../src/services/recommendation-continuous.mjs';
import {molarPriceSummaries,molarCostDimension,readVerifiedDensity,catalogueDensity} from '../src/services/procurement-molar.mjs';
import {procurementTargets} from '../src/services/procurement-identity.mjs';
import {deriveSchemeRequirements} from '../src/services/procurement-policy.mjs';
import {recommendationCsv} from '../src/services/recommendation-policy.mjs';
import {executeRecommendation} from '../src/services/recommendation-service.mjs';

const candidate={id:'A',name:'ethanol fixture',canonicalSmiles:'CCO',scoringTarget:{status:'resolved',contextKey:'G',fixedReactants:[]}};
const source={id:'S1',kind:'full-text',title:'Software fixture',text:'Synthetic support, not chemistry evidence',available:true};
const draft=(value=17.5)=>({candidateId:'A',dimensions:CONTINUOUS_DIMENSIONS.filter(d=>d.key!=='cost').map(d=>({key:d.key,basis:'direct',reason:'Synthetic fixture explaining applicability.',sourceIds:['S1'],assumptions:[],missing:[],criteria:d.criteria.map(c=>({key:c.key,score:value,reason:'Fixture: between stated rubric anchors.',sourceIds:['S1']}))})),hardConflict:false,conflictReason:'',followupQueries:[]});
const cost={key:'cost',score:50,range:[50,50],scale:100,basis:'rule',sources:[],assumptions:[],missing:[],reason:'fixture'};
const settings={country:'CN',currency:'CNY',fx:[],allowImport:false};
const date=new Date().toISOString().slice(0,10);
const quote=patch=>({name:'ethanol fixture',smiles:'CCO',cas:'64-17-5',supplier:'Supplier A',form:'neat',purity:'99%',concentration:'',amount:46.069,unit:'g',price:100,currency:'CNY',country:'CN',date,url:'https://example.com/quote',status:'unverified',...patch});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);

test('continuous criterion arithmetic, equal mean, partial bounds and explicit conflict veto',()=>{
 const a=normalizeContinuousAssessment(candidate,draft(),[source],{cost});
 assert.equal(a.dimensions[0].score,70);near(a.score,66.67);assert.equal(a.scale,100);assert.equal(a.version,CONTINUOUS_VERSION);
 assert.ok(Object.values(a.weights).every(v=>v===1/6));
 const partial=draft();partial.dimensions[0].criteria[0].score=null;
 const b=normalizeContinuousAssessment(candidate,partial,[source],{cost});assert.equal(b.score,null);assert.deepEqual(b.dimensions[0].range,[52.5,77.5]);near(b.range[0],63.75);near(b.range[1],67.92);
 const invalid=draft();invalid.dimensions[0].criteria[0].score=25.01;invalid.dimensions[1].criteria[0].sourceIds=['invented'];
 const c=normalizeContinuousAssessment(candidate,invalid,[source],{cost});assert.equal(c.dimensions[0].score,null);assert.equal(c.dimensions[1].score,null);
 assert.equal(normalizeContinuousAssessment(candidate,{...draft(),hardConflict:true,conflictReason:'Explicit fixture conflict'},[source],{cost}).status,'excluded');
 assert.equal(normalizeContinuousAssessment({...candidate,scoringTarget:{status:'unresolved'}},draft(),[source],{cost}).dimensions.every(d=>d.score===null),true);
 const duplicate=draft();duplicate.dimensions[0].criteria[1]={...duplicate.dimensions[0].criteria[0]};assert.equal(normalizeContinuousAssessment(candidate,duplicate,[source],{cost}).dimensions[0].score,null);
 const csv=recommendationCsv({id:'R',result:{assessments:[a],portfolio:{selectedIds:['A']},molarPrices:[{candidateId:'A',median:.1,currency:'CNY',unit:'mmol'}]}});assert.match(csv,/dimension_scale/);assert.match(csv,/17.5/);assert.match(csv,/mmol/);
});
test('structural safety fallback remains explicitly coarse and cannot become clearance',()=>{
 const d=draft();d.dimensions.find(x=>x.key==='safety').basis='unknown';
 const a=normalizeContinuousAssessment(candidate,d,[source],{safetyFallback:{score:1,reason:'Known structural alert fixture',source:{kind:'structural-risk-alert'},assumptions:['Not clearance'],missing:['SDS']}});
 const s=a.dimensions.find(d=>d.key==='safety');assert.equal(s.score,25);assert.equal(s.mode,'coarse-structural-alert');assert.equal(a.executionStatus,'review-required');
 const metadata=normalizeContinuousAssessment(candidate,draft(25),[{...source,kind:'metadata'}]);assert.equal(metadata.dimensions.find(d=>d.key==='safety').score,null);
});
test('molar unit prices work without quantities, retain sources and deduplicate supplier packages',async()=>{
 const rows=[quote({}),quote({supplier:'Supplier B',price:200}),quote({supplier:'Supplier C',price:300}),quote({amount:92.138,price:1})];
 const [p]=await molarPriceSummaries([candidate],rows,[],settings);near(p.median,.2);assert.equal(p.groups[0].count,3);assert.equal(p.offers.length,4);assert.equal(p.offers[0].conversion.method,'mass-over-molecular-weight');assert.equal(p.offers[0].url,'https://example.com/quote');
 const [mass]=await molarPriceSummaries([candidate],[quote({amount:46069,unit:'mg'})],[],settings);near(mass.median,.1);
 const [amount]=await molarPriceSummaries([candidate],[quote({amount:1,unit:'mol'})],[],settings);near(amount.median,.1);
 const [fx]=await molarPriceSummaries([candidate],[quote({currency:'USD'})],[],{...settings,fx:[{from:'USD',to:'CNY',rate:7,date,source:'fixture'}]});near(fx.median,.7);assert.equal(fx.offers[0].originalCurrency,'USD');
});
test('volume quotes require verified density; molar solutions use explicit concentration',async()=>{
 const q=quote({amount:100,unit:'mL'}),identity={smiles:'CCO',cas:'64-17-5'},density={value:.789,unit:'g/mL',temperature:20,smiles:'CCO',source:{url:'https://example.com/density',text:'0.789 g/mL at 20 C'}};
 const [missing]=await molarPriceSummaries([candidate],[q],[],settings);assert.equal(missing.median,null);assert.match(missing.missing.join(),/密度/);
 const [p]=await molarPriceSummaries([candidate],[],[{identity,density,rows:[q]}],settings);near(p.median,100/(100*.789/46.069*1000));
 const [wrong]=await molarPriceSummaries([candidate],[],[{identity,density:{...density,smiles:'CO'},rows:[q]}],settings);assert.equal(wrong.median,null);
 const [solution]=await molarPriceSummaries([candidate],[{...q,form:'solution',concentration:'2 M'}],[],settings);near(solution.median,.5);
 const [unknown]=await molarPriceSummaries([candidate],[{...q,form:'solution',concentration:'10%'}],[],settings);assert.equal(unknown.median,null);
 for(const patch of [{smiles:'CO',cas:'67-56-1'},{price:null,kind:'inventory'},{date:'2020-01-01'},{currency:'USD'},{country:'AU'},{shipsTo:'AU'}]){const [r]=await molarPriceSummaries([candidate],[quote(patch)],[],settings);assert.equal(r.median,null,JSON.stringify(patch));}
});
test('verified density reads exact record and rejects ambiguous, relative and unspecified values',async()=>{
 const identity={cid:1,smiles:'CCO'},readFor=texts=>async()=>({status:200,text:JSON.stringify({Record:{RecordNumber:1,Section:[{TOCHeading:'Density',Information:texts.map(String=>({Value:{StringWithMarkup:[{String}]}}))}]}})});
 const density=await readVerifiedDensity(identity,{read:readFor(['0.789 g/mL at 20 °C'])});assert.equal(density.value,.789);
 for(const values of [['0.789 g/mL'],['0.78–0.79 g/mL at 20 °C'],['relative density 0.789 at 20 °C'],['0.78 g/mL at 20 C','0.79 g/mL at 20 C']])assert.equal(await readVerifiedDensity(identity,{read:readFor(values)}),null);
 assert.equal(await readVerifiedDensity({...identity,cid:2},{read:readFor(['0.789 g/mL at 20 C'])}),null);
 const page={url:'https://www.chemicalbook.com/CAS_64-17-5.htm',html:'<p>密度 0.789 g/mL at 20 °C 蒸气密度 1.5 (vs air)</p>'};
 assert.equal(catalogueDensity({...identity,cas:'64-17-5'},[page]).value,.789);
 assert.equal(catalogueDensity({...identity,cas:'67-56-1'},[page]),null);
 assert.equal(catalogueDensity({...identity,cas:'64-17-5'},[{...page,html:'蒸气密度 0.789 g/mL at 20 °C'}]),null);
});
test('reference standards and bulk prices never override normal synthesis reagent quotes',async()=>{
 const [p]=await molarPriceSummaries([candidate],[quote({price:100}),quote({name:'Ethanol (standard)',amount:10,unit:'mg',price:300}),quote({amount:25,unit:'kg',price:43,supplier:'Bulk'})],[],settings);
 near(p.median,.1);assert.equal(p.priceGrade,'laboratory');assert.equal(p.groups.length,3);
 const [standard]=await molarPriceSummaries([candidate],[quote({name:'Ethanol (standard)'})],[],settings);assert.equal(standard.median,null);assert.match(standard.missing.join(),/标准品/);
});
test('cost benchmark is continuous, context-bound, currency-bound and insensitive to duplicate compounds',()=>{
 const item=(id,price,patch={})=>({candidateId:id,identity:id,contextKey:'G',currency:'CNY',median:price,selectedGroupId:'Q',groups:[{id:'Q',samples:[],limited:false}],...patch});
 const a=item('A',1),b=item('B',3),others=[item('X',999,{contextKey:'other'}),item('Y',999,{currency:'USD'})];
 const d=molarCostDimension(a,[a,b,...others,item('A',1)]);near(d.score,100/1.5);assert.equal(d.benchmark.value,2);assert.equal(d.scale,100);
 assert.equal(molarCostDimension(a,[a,...others]),null);assert.equal(molarCostDimension(item('Z',null),[a,b]),null);
 assert.ok(molarCostDimension(item('C',1.1),[a,b]).score<d.score);
});
test('non-reagent statements are neither lookup targets nor cost requirements',()=>{
 const names=['拟不额外添加','不添加','无外加催化剂','none'];assert.deepEqual(procurementTargets(names.map(name=>({name,candidateId:'A'})),[]),[]);
 const rows=deriveSchemeRequirements({candidates:[candidate],screenings:[{candidateId:'A',parameters:{catalyst:{value:names[2]},base:{value:names[0]},additives:{value:names[1]}}}]});assert.equal(rows.length,1);
});
test('worker uses the new schema end to end and cost-only refresh reuses all chemical criteria',async()=>{
 const candidates=[candidate,{...candidate,id:'B',name:'methanol fixture',canonicalSmiles:'CO'}],input={scoringVersion:CONTINUOUS_VERSION,candidates,contract:{goal:'fixture',sourceScope:'project'},quotes:[quote({}),quote({smiles:'CO',cas:'67-56-1',amount:32.042,price:300})],settings:{...settings,onlineQuotes:false,budget:null,selectionCount:2},requirements:[]};
 let saved,calls=0;
 const deps={repository:{recommendationCheckpoint:async(_task,c)=>{saved=c;}},verifySources:async()=>{},retrieve:async()=>({sources:[]}),generate:async({context,outputSchema})=>{
  calls++;assert.equal(outputSchema.name,'research_priority_continuous_v1');assert.ok(context.rubric.every(d=>d.max===100));
  return {output:{assessments:context.candidates.map(c=>{const d=draft(c.smiles==='CCO'?17.5:16.2);d.candidateId=c.id;d.dimensions.forEach(x=>{x.basis='analogy';x.assumptions=['Synthetic software-only analogy'];x.criteria.forEach(y=>y.sourceIds=[]);});return d;})},usage:{input_tokens:10,output_tokens:10}};
 }};
 const task={id:'T',project_id:'P',input};const result=await executeRecommendation(task,deps);assert.equal(result.scale,100);assert.equal(result.assessments.length,2);assert.equal(result.assessments[0].dimensions[0].score,70);assert.ok(result.assessments[0].dimensions.find(d=>d.key==='cost').score>50);
 const before=calls;const again=await executeRecommendation({...task,checkpoint:saved},deps);assert.equal(calls,before);assert.deepEqual(again.assessments,result.assessments);
});
