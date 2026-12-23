import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeRows,analysisFiles} from '../src/services/mcp-analysis.mjs';
import {authorize,allowedUrl,validateSchema,validateRows,seal,unseal} from '../src/services/mcp-policy.mjs';
import {discoverTools,callExternal} from '../src/services/mcp-client.mjs';
import {parseMcpDataset} from '../src/services/mcp-dataset.mjs';
import {externalArtifacts} from '../src/services/mcp-artifacts.mjs';
import {digest} from '../src/services/mcp-policy.mjs';
import {execFileSync} from 'node:child_process';
import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {lightPlanningContext,boundChatContext} from '../src/services/research-chat-service.mjs';
import {checkData} from '../../../services/mcp-analysis/server.mjs';

test('data quality checks count absent fields and whitespace without classifying zero as missing',()=>{
 const result=checkData([{group:'acid',yield:0},{yield:0,group:'acid'},{group:'amine'},{group:'alcohol',yield:'  '}]);
 assert.equal(result.missingCells,2);assert.equal(result.duplicateRows,1);assert.equal(result.totalRows,4);
});

test('direct-answer planning retains completed MCP numerical results and their evidence boundary',()=>{
 const mcpAnalyses=[{id:'task',status:'completed',summary:{groups:[{group:'acid',mean:65,n:2}]} }];
 const result=boundChatContext(lightPlanningContext({mcpAnalyses,mcpAnalysisInstructions:'descriptive only'}));
 assert.deepEqual(result.mcpAnalyses,mcpAnalyses);assert.equal(result.mcpAnalysisInstructions,'descriptive only');
 validateSchema({$schema:'https://json-schema.org/draft/2020-12/schema',type:'array',prefixItems:[{type:'number'}],maxItems:1},[1]);
});

test('stable provenance hashes survive database key ordering and embedded outputs are files only',()=>{
 assert.equal(digest([{b:2,a:1}]),digest([{a:1,b:2}]));
 const files=externalArtifacts({content:[{type:'resource',resource:{uri:'memory://x',mimeType:'text/csv',text:'x,y\n1,2'}},{type:'image',mimeType:'image/png',data:Buffer.from('fixture').toString('base64')},{type:'resource_link',uri:'http://internal.invalid/secret'},{type:'resource',resource:{mimeType:'text/html',text:'<script>bad()</script>'}}]});
 assert.equal(files.length,2);assert.equal(files[0].bytes.toString(),'x,y\n1,2');assert.equal(files[1].bytes.toString(),'fixture');
});

test('descriptive analysis retains every row, flags missing/outliers/duplicates and preserves true zero',()=>{
 const rows=[{group:'acid',yield:0},{group:'acid',yield:'100%'},{group:'amine',yield:0.5},{group:'amine',yield:''},{group:'amine',yield:999},{group:'acid',yield:0}];
 const r=analyzeRows(rows,{groupColumn:'group',valueColumn:'yield',unit:'fraction'});
 assert.equal(r.totalRows,6);assert.equal(r.includedRows,4);assert.equal(r.excluded.length,2);assert.deepEqual(r.duplicateRows,[6]);assert.equal(r.groups.find(g=>g.group==='acid').mean,100/3);assert.equal(r.groups.find(g=>g.group==='amine').mean,50);assert.equal(r.groups.find(g=>g.group==='amine').sd,null);
 assert.equal(r.groups.reduce((n,g)=>n+g.n,0)+r.excluded.length,r.totalRows);
 assert.throws(()=>analyzeRows(rows,{groupColumn:'not-there',valueColumn:'yield'}));
 const files=analysisFiles(r);assert.equal(files.length,3);assert.ok(files.find(f=>f.name.endsWith('.svg')).text.includes('<svg'));
});
test('project scope, explicit origins and argument validation fail closed',()=>{
 const p={id:'client',project_ids:['P'],scopes:['read']};authorize(p,'P');assert.throws(()=>authorize(p,'Q'));assert.throws(()=>authorize(p,'P',true));
 assert.throws(()=>allowedUrl('http://127.0.0.1:22',{AUTO_R_MCP_ALLOWED_ORIGINS:''}));assert.equal(allowedUrl('http://127.0.0.1:4181/mcp',{AUTO_R_MCP_ALLOWED_ORIGINS:'http://127.0.0.1:4181'}).pathname,'/mcp');
 assert.throws(()=>allowedUrl('https://user:pass@example.com',{AUTO_R_MCP_ALLOWED_ORIGINS:'https://example.com'}));
 assert.throws(()=>validateSchema({type:'object',properties:{n:{type:'number'}},additionalProperties:false},{n:'2'}));
 assert.throws(()=>validateRows([{a:Infinity}]));assert.throws(()=>validateRows([{a:{secret:'x'}}]));
});
test('credential encryption authenticates ciphertext and never stores cleartext',async()=>{
 process.env.AUTO_R_MCP_SECRET_KEY='a1'.repeat(32);const value=await seal('not-a-real-token');assert.ok(!value.includes('not-a-real'));assert.equal(await unseal(value),'not-a-real-token');await assert.rejects(unseal(value.slice(0,-4)+'AAAA'));delete process.env.AUTO_R_MCP_SECRET_KEY;
});
test('real stdio SDK discovery and call use an independent service process',async()=>{
 const c={transport:'stdio',endpoint:'example-analysis',enabled:true},tools=await discoverTools(c);assert.deepEqual(tools.map(t=>t.name),['analyze_yields','check_data']);
 const t=tools[0];c.tools=tools;c.approvals={[t.name]:{fingerprint:t.fingerprint}};
 const args={rows:[{class:'alcohol',yield:40},{class:'alcohol',yield:80}],groupColumn:'class',valueColumn:'yield',unit:'percent'};
 const result=await callExternal(c,{tool:t.name,fingerprint:t.fingerprint,arguments:args});assert.equal(result.output.structuredContent.groups[0].mean,60);
 await assert.rejects(callExternal(c,{tool:t.name,fingerprint:'wrong',arguments:args}),/版本/);
 await assert.rejects(callExternal(c,{tool:t.name,fingerprint:t.fingerprint,arguments:{...args,unit:'made-up'}}),/参数/);
});
test('CSV parser preserves quoted fields and rejects duplicate headers without truncation',async()=>{
 const p=await parseMcpDataset({filename:'data.csv',base64:Buffer.from('class,yield\n"acid,aryl",40\nalcohol,80\n').toString('base64')});assert.equal(p.sheets[0].count,2);assert.equal(p.sheets[0].rows[0].class,'acid,aryl');
 const duplicate=await parseMcpDataset({filename:'data.csv',base64:Buffer.from('class,class\na,b').toString('base64')});assert.match(duplicate.sheets[0].error,/重复/);
});
test('large workbook catalogs parse only the selected sheet and tolerate missing dimensions',async()=>{
 const script=`from openpyxl import Workbook
import io, zipfile, re, base64
b=Workbook(); b.active.title='Index'; b.active.append(['id']); b.active.append([1])
for i in range(41):
 s=b.create_sheet('Sheet'+str(i)); s.append(['class','yield']); s.append(['acid',65])
raw=io.BytesIO(); b.save(raw); output=io.BytesIO()
with zipfile.ZipFile(raw) as source, zipfile.ZipFile(output,'w') as target:
 for name in source.namelist():
  data=source.read(name)
  if name.startswith('xl/worksheets/'): data=re.sub(rb'<dimension[^>]*/>',b'',data)
  target.writestr(name,data)
print(base64.b64encode(output.getvalue()).decode())`;
 const base64=execFileSync(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B','-c',script],{encoding:'utf8'}).trim();
 const result=await parseMcpDataset({filename:'many-sheets.xlsx',base64,sheet:'Sheet40'});
 assert.equal(result.sheets.length,42);assert.equal(result.sheets.filter(s=>s.previewed).length,1);assert.equal(result.sheets.at(-1).rows[0].yield,65);assert.equal(result.sheets[0].count,null);
});
test('checkMcpOrigin permits configured public HTTPS domain and verified same-host HTTPS while rejecting foreign origins',async()=>{
 const {checkMcpOrigin}=await import('../src/services/mcp-server.mjs');
 const env={CHEMMIND_PUBLIC_URL:'https://chem.example.org',AUTO_R_MCP_BROWSER_ORIGINS:'http://localhost:4173'};
 assert.doesNotThrow(()=>checkMcpOrigin({headers:{origin:'https://chem.example.org',host:'127.0.0.1:4173'}},env));
 assert.doesNotThrow(()=>checkMcpOrigin({headers:{origin:'https://portal.example.org',host:'portal.example.org','x-forwarded-proto':'https'}},{}));
 assert.throws(()=>checkMcpOrigin({headers:{origin:'https://evil.example.org',host:'chem.example.org','x-forwarded-proto':'https'}},env),/不允许的浏览器来源/);
 assert.throws(()=>checkMcpOrigin({headers:{origin:'http://portal.example.org',host:'portal.example.org','x-forwarded-proto':'https'}},{}),/不允许的浏览器来源/);
});
