import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
const python=process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE;
test('packaged optimization tools use the shared worker over actual MCP stdio',async()=>{
 execFileSync(process.execPath,['services/mcp-analysis/scripts/build.mjs']);
 const client=new Client({name:'optimization-test',version:'1.0.0'});
 const transport=new StdioClientTransport({command:process.execPath,args:['services/mcp-analysis/server.mjs','--optimization'],env:{PATH:process.env.PATH,AUTO_R_PYTHON_EXECUTABLE:python},stderr:'pipe'});
 try{await client.connect(transport);assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['analyze_yields','check_data','optimization_recommend','optimization_replay']);
  const observations=[10,20,30,40,50].map((value,i)=>({id:`r${i}`,values:{x:i},value})),factors=[{name:'x',type:'numeric'}];
  const recommendation=await client.callTool({name:'optimization_recommend',arguments:{factors,observations,candidates:[{id:'new',values:{x:6}},{id:'measured',values:{x:0}}],includeArtifacts:true,language:'en'}});
  assert.ok(!recommendation.isError,JSON.stringify(recommendation));assert.equal(recommendation.structuredContent.recommendations[0].id,'new');assert.equal(recommendation.structuredContent.excluded[0].id,'measured');assert.ok(recommendation.content.some(c=>c.type==='resource'));
  const replay=await client.callTool({name:'optimization_replay',arguments:{factors,observations,initialSize:2,repeats:3,language:'en'}});assert.ok(!replay.isError,JSON.stringify(replay));assert.equal(replay.structuredContent.replay.traces.length,60);
  const invalid=await client.callTool({name:'optimization_recommend',arguments:{factors,observations,candidates:[{id:'leak',values:{x:6},value:99}],language:'en'}});assert.equal(invalid.isError,true);
 }finally{await client.close();await transport.close();}
});
