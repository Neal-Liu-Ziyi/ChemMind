import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {schemeWorkbookPricing} from '../src/services/scheme-workbook-pricing.mjs';
import {schemeWorkbookData,researchSchemeWorkbook} from '../src/services/research-scheme-workbook.mjs';
import {documentParserSettings} from '../src/services/document-parser-settings.mjs';

const date=new Date().toISOString().slice(0,10);
const methanol={name:'甲醇',canonicalSmiles:'CO',cas:'67-56-1'};
const quote=(overrides={})=>({name:'甲醇',smiles:'CO',cas:'67-56-1',supplier:'测试供应商',price:120,amount:100,unit:'mmol',currency:'CNY',purity:'99%',form:'neat',country:'CN',date,url:'https://example.org/methanol',status:'confirmed',...overrides});
const settings={currency:'CNY',country:'CN',allowImport:false,fx:[]};
const screen={id:'S1',label:'E1',candidateId:'C1',parameters:{solvent:{value:'未确认混合溶剂',basis:'transfer-proposal'}}};
const experiments=[{screen,reactants:[methanol,{name:'身份未明确的底物'}]}];

test('saved quotes include exact-identity prices and unknown reagents without name-only or conflicting CAS matches',async()=>{
 const pricing=await schemeWorkbookPricing(experiments,{settings,quotes:[quote(),quote({supplier:'另一家',price:140,url:'https://example.org/second'}),quote({supplier:'错误结构',smiles:'CCO',price:1}),quote({supplier:'错误CAS',cas:'64-17-5',price:2}),quote({name:'身份未明确的底物',supplier:'同名异物',smiles:'O',cas:'7732-18-5'})]});
 assert.match(pricing.summaries[0].text,/1.3 CNY\/mmol/);
 assert.match(pricing.summaries[0].text,/身份未明确的底物：暂无报价/);
 assert.match(pricing.summaries[0].text,/未确认混合溶剂：暂无报价/);
 assert.match(pricing.summaries[0].text,/https:\/\/example.org\/second/);
 assert.equal(pricing.summaries[0].url,null,'Multiple source links remain visible text, never one misleading click target');
});

test('public CAS-only listings use saved exact structure identity; missing density and stale quotes retain original prices',async()=>{
 const online=[{identity:{smiles:'CO',cas:'67-56-1'},rows:[quote({smiles:'',unit:'mL',amount:100,status:'unverified'})]}];
 const pricing=await schemeWorkbookPricing([{screen:{...screen,parameters:{}},reactants:[{name:'甲醇',canonicalSmiles:'CO'}]}],{settings,online,quotes:[quote({date:'2001-01-01',supplier:'历史报价'})]});
 assert.match(pricing.summaries[0].text,/120 CNY \/ 100 mL（包装价，摩尔单价待换算）/);
 assert.equal(pricing.summaries[0].url,'https://example.org/methanol');
 const stale=await schemeWorkbookPricing(experiments,{settings,quotes:[quote({date:'2001-01-01'})]});
 assert.match(stale.summaries[0].text,/甲醇：暂无报价/);assert.doesNotMatch(stale.summaries[0].text,/120/);
});

test('per-experiment reactants and condition identities remain separate; export does not mutate saved data',async()=>{
 const second={screen:{...screen,id:'S2',label:'E2',candidateId:'C2',parameters:{}},reactants:[{name:'水',canonicalSmiles:'O'}]};
 const input={settings,quotes:[quote(),quote({smiles:'O',cas:'7732-18-5',supplier:'水供应商',price:10})],requirements:[{candidateId:'C1',screeningId:'S1',name:'甲醇溶剂',smiles:'CO',source:{field:'solvent'}},{candidateId:'C2',name:'其他试剂',smiles:'CCO',source:{field:'solvent'}}]};
 const before=JSON.stringify(input),pricing=await schemeWorkbookPricing([experiments[0],second],input);
 assert.match(pricing.summaries[0].text,/甲醇溶剂/);assert.doesNotMatch(pricing.summaries[0].text,/其他试剂/);
 assert.match(pricing.summaries[1].text,/水：0.1 CNY\/mmol/);assert.doesNotMatch(pricing.summaries[1].text,/甲醇/);
 assert.equal(JSON.stringify(input),before);
});

test('saved lookup exchange rates and density restore the same molar conversion without another lookup',async()=>{
 const online=[{identity:{smiles:'CO',cas:'67-56-1'},fx:[{from:'CNY',to:'USD',rate:0.15,date,source:'https://example.org/fx'}],density:{value:0.791,unit:'g/mL',smiles:'CO',source:{url:'https://example.org/density',text:'0.791 g/mL'}},rows:[quote({unit:'ml',amount:100,price:120})]}];
 const pricing=await schemeWorkbookPricing([{screen:{...screen,parameters:{}},reactants:[methanol]}],{settings:{...settings,currency:'USD'},online});
 const expected=Number((18/(100*0.791/32.042*1000)).toPrecision(6));assert.match(pricing.summaries[0].text,new RegExp(`${expected} USD/mmol`));
});

test('Excel appends only one price/webpage column with no extra sheet or changed experiment rows',async()=>{
 const run={version:1,status:'completed',request:{},result:{candidates:[{id:'C1',reactants:experiments[0].reactants}],screenings:[{...screen,purpose:'验证导出布局'}],products:[]}};
 const options={procurement:{settings,quotes:[quote()]}};
 const data=await schemeWorkbookData(run,options);assert.equal(data.columns.at(-1).title,'试剂价格与网页');assert.equal(data.rows.length,1);
 const bytes=await researchSchemeWorkbook(run,options);
 const inspect=promisify(execFile)(documentParserSettings().python,['-I','-B','-c',`import sys,io,json
from openpyxl import load_workbook
w=load_workbook(io.BytesIO(sys.stdin.buffer.read()),data_only=False);s=w['实验方案'];c=s.cell(2,s.max_column)
print(json.dumps({'header':s.cell(1,s.max_column).value,'summary':c.value,'url':c.hyperlink.target,'height':s.row_dimensions[2].height,'rows':s.max_row,'sheets':w.sheetnames,'formulas':sum(c.data_type=='f' for ws in w for row in ws for c in row)},ensure_ascii=False))`],{encoding:'utf8'});
 inspect.child.stdin.end(bytes);const actual=JSON.parse((await inspect).stdout);
 assert.equal(actual.header,'试剂价格与网页');assert.match(actual.summary,/甲醇：1.2 CNY\/mmol/);assert.equal(actual.url,'https://example.org/methanol');assert.ok(actual.height>64);assert.equal(actual.rows,2);assert.equal(actual.formulas,0);assert.deepEqual(actual.sheets,['实验方案','依据与待确认']);
 if(process.env.SCHEME_PRICING_PREVIEW_PATH)await writeFile(process.env.SCHEME_PRICING_PREVIEW_PATH,bytes);
});
