import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';

test('bidirectional MCP: real HTTP and stdio, scoped tokens, durable tasks, recovery, artifacts and revocation',
 {skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:120000},async t=>{
 const dbName=`auto_r_mcp_test_${Date.now()}`,serverUrl=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
 const admin=new pg.Pool({connectionString:serverUrl});await admin.query(`CREATE DATABASE ${dbName}`);const url=new URL(serverUrl);url.pathname='/'+dbName;process.env.DATABASE_URL=url.href;process.env.AUTO_R_MCP_SECRET_KEY='b2'.repeat(32);
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();await admin.query(`DROP DATABASE ${dbName}`);await admin.end();});
 assert.equal((await db.query('SELECT current_database() name')).rows[0].name,dbName);
 await (await import('../apps/api/src/repositories/research-state-repository.mjs')).initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),repo=await import('../apps/api/src/repositories/mcp-repository.mjs'),service=await import('../apps/api/src/services/mcp-service.mjs'),protocol=await import('../apps/api/src/services/mcp-server.mjs');
 const principal={id:'admin:test',admin:true},p=(await research.createResearchProject({name:'MCP fixture'})).project,q=(await research.createResearchProject({name:'Other fixture'})).project;
 const {enableLocalAnalysis}=await import('../apps/api/src/services/mcp-setup.mjs');
 await assert.rejects(enableLocalAnalysis({id:'reader',project_ids:[p.id],scopes:['read']},p.id),/管理员/);
 const [local,localAgain]=await Promise.all([enableLocalAnalysis(principal,p.id),enableLocalAnalysis(principal,p.id)]);
 assert.equal(local.id,localAgain.id);assert.equal(local.revision,localAgain.revision);
 assert.equal(local.status,'ready');assert.deepEqual(local.project_ids,[p.id]);
 assert.ok(local.approvals.analyze_yields.automatic&&local.approvals.check_data.automatic);
 assert.equal((await service.availableTools(principal,q.id)).length,0);
 const localData=await repo.addDataset(principal,p.id,{name:'Local analysis fixture',rows:[{class:'acid',yield:60},{class:'acid',yield:80}]});
 const localTask=await service.submitAnalysis(principal,p.id,{kind:'external',connectionId:local.id,tool:'analyze_yields',datasetId:localData.id,arguments:{groupColumn:'class',valueColumn:'yield',unit:'percent'},requestKey:'local-setup-acceptance'});
 await service.executeMcpTask(await repo.claim());
 const localDone=await repo.task(principal,p.id,localTask.id);assert.equal(localDone.status,'completed',localDone.error);assert.equal(localDone.result.analysis.groups[0].mean,70);assert.equal(localDone.result.verification.status,'recomputed');
 const rw=await repo.createToken(principal,{name:'fixture',projectIds:[p.id],write:true}),ro=await repo.createToken(principal,{name:'reader',projectIds:[p.id]});
 const server=http.createServer(protocol.handleMcpProtocol);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const endpoint=`http://127.0.0.1:${server.address().port}/mcp`;
 async function connect(token){const c=new Client({name:'independent-test-client',version:'1.0.0'});await c.connect(new StreamableHTTPClientTransport(new URL(endpoint),{requestInit:{headers:{Authorization:`Bearer ${token}`}}}));t.after(()=>c.close());return c;}
 const client=await connect(rw.token),read=await connect(ro.token);const call=async(name,args={})=>{const r=await client.callTool({name,arguments:args});assert.ok(!r.isError,JSON.stringify(r));return r.structuredContent;};
 assert.ok((await client.listTools()).tools.some(t=>t.name==='submit_analysis'));assert.ok(!(await read.listTools()).tools.some(t=>t.name==='submit_analysis'));
 assert.deepEqual((await call('list_projects')).projects.map(x=>x.id),[p.id]);assert.equal((await client.callTool({name:'get_project_context',arguments:{projectId:q.id}})).isError,true);
 assert.equal((await client.listResources()).resources.length,1);await assert.rejects(client.readResource({uri:`autoresearch://project/${q.id}`}));
 assert.equal((await read.callTool({name:'import_dataset',arguments:{projectId:p.id,name:'forbidden',rows:[{x:1}]}})).isError,true);
 const session=await(await import('../apps/api/src/repositories/research-chat-repository.mjs')).createChatSession(p.id);
 await db.query("INSERT INTO research_chat_jobs(id,project_id,session_id,request_key,request_hash,message,state,result) VALUES('mcp-saved-recommendation',$1,$2,'fixture','fixture','推荐','completed',$3)",[p.id,session.id,{reactionCandidates:[{id:'RC-fixture',title:'Saved methanol proposal',reactants:[{name:'methanol'}],product:{name:'unverified product'}}]}]);
 const recommendations=await call('list_recommendations',{projectId:p.id});assert.equal(recommendations.total,1);assert.equal(recommendations.records[0].reactants[0].name,'methanol');
 assert.deepEqual((await call('search_project_literature',{projectId:p.id,query:'sulfonyl azide'})).sources,[]);
 const d=await call('import_dataset',{projectId:p.id,name:'Test dataset',rows:[{class:'acid',yield:40},{class:'acid',yield:80},{class:'amine',yield:60}]});
 await assert.rejects(repo.dataset(principal,q.id,d.id),/不属于/);
 const submitted=await call('submit_analysis',{projectId:p.id,kind:'builtin',datasetId:d.id,parameters:{groupColumn:'class',valueColumn:'yield',unit:'percent'},requestKey:'one'});
 assert.equal((await call('submit_analysis',{projectId:p.id,kind:'builtin',datasetId:d.id,parameters:{groupColumn:'class',valueColumn:'yield',unit:'percent'},requestKey:'one'})).id,submitted.id);
 assert.equal((await client.callTool({name:'submit_analysis',arguments:{projectId:p.id,kind:'builtin',datasetId:d.id,parameters:{groupColumn:'class',valueColumn:'yield',unit:'numeric'},requestKey:'one'}})).isError,true);
 await service.executeMcpTask(await repo.claim());const done=await call('get_task_status',{projectId:p.id,taskId:submitted.id});assert.equal(done.status,'completed');assert.equal(done.result.groups[0].mean,60);assert.equal(done.result.artifacts.length,3);
 const file=await call('get_artifact',{projectId:p.id,artifactId:done.result.artifacts[1].id});assert.match(Buffer.from(file.base64,'base64').toString(),/acid/);
 assert.equal((await client.callTool({name:'get_artifact',arguments:{projectId:q.id,artifactId:file.id}})).isError,true);
 let c=await repo.saveConnection(principal,{name:'stdio analysis',transport:'stdio',endpoint:'example-analysis',projectIds:[p.id]});
 c=await service.testConnection(principal,c.id);c=await repo.approveTools(principal,c.id,{revision:c.revision,tools:[{name:'analyze_yields',effect:'compute',rowParameter:'rows',automatic:true}]});
 const external=await service.submitAnalysis(principal,p.id,{kind:'external',datasetId:d.id,connectionId:c.id,tool:'analyze_yields',arguments:{groupColumn:'class',valueColumn:'yield',unit:'percent'},requestKey:'external'});await service.executeMcpTask(await repo.claim());
 const extDone=await repo.task(principal,p.id,external.id);assert.equal(extDone.status,'completed',extDone.error);assert.deepEqual(extDone.result.analysis.groups,done.result.groups);
 await assert.rejects(service.submitAnalysis(principal,q.id,{kind:'external',connectionId:c.id,tool:'analyze_yields',arguments:{},requestKey:'blocked'}),/授权/);
 const pending=await service.submitAnalysis(principal,p.id,{kind:'builtin',datasetId:d.id,parameters:{groupColumn:'class',valueColumn:'yield'},requestKey:'cancel'});await repo.cancel(principal,p.id,pending.id);assert.equal((await repo.task(principal,p.id,pending.id)).status,'cancelled');assert.equal(await repo.claim(),null);
 // External effects are not replayed on a lost lease; builtin computations can safely resume.
 const recover=await service.submitAnalysis(principal,p.id,{kind:'builtin',datasetId:d.id,parameters:{groupColumn:'class',valueColumn:'yield'},requestKey:'recover'});const stale=await repo.claim();await db.query("UPDATE mcp_tasks SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[stale.id]);const fresh=await repo.claim();assert.equal(fresh.id,recover.id);assert.notEqual(fresh.lease_token,stale.lease_token);await repo.finish(stale,'completed',{bad:true});assert.equal((await repo.task(principal,p.id,fresh.id)).status,'running');await service.executeMcpTask(fresh);
 const unknown=await service.submitAnalysis(principal,p.id,{kind:'external',datasetId:d.id,connectionId:c.id,tool:'analyze_yields',arguments:{groupColumn:'class',valueColumn:'yield',unit:'percent'},requestKey:'unknown'});await repo.claim();await db.query("UPDATE mcp_tasks SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[unknown.id]);assert.equal(await repo.claim(),null);assert.equal((await repo.task(principal,p.id,unknown.id)).status,'unknown');
 // A separate HTTP MCP server proves outbound transport works as well as inbound.
 const {analysisServer}=await import('../services/mcp-analysis/server.mjs'),{StreamableHTTPServerTransport}=await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
 const remote=http.createServer(async(req,res)=>{const s=analysisServer(),transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});res.on('close',()=>void s.close());await s.connect(transport);await transport.handleRequest(req,res);});await new Promise(resolve=>remote.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>remote.close(resolve)));const remoteUrl=`http://127.0.0.1:${remote.address().port}/mcp`;process.env.AUTO_R_MCP_ALLOWED_ORIGINS=new URL(remoteUrl).origin;
 let httpConnection=await repo.saveConnection(principal,{name:'HTTP analysis',transport:'http',endpoint:remoteUrl,projectIds:[p.id]});httpConnection=await service.testConnection(principal,httpConnection.id);httpConnection=await repo.approveTools(principal,httpConnection.id,{revision:httpConnection.revision,tools:[{name:'check_data',effect:'compute',rowParameter:'rows'}]});
 const httpTask=await service.submitAnalysis(principal,p.id,{kind:'external',datasetId:d.id,connectionId:httpConnection.id,tool:'check_data',arguments:{},requestKey:'http'});await service.executeMcpTask(await repo.claim());assert.equal((await repo.task(principal,p.id,httpTask.id)).result.output.structuredContent.totalRows,3);
 const blockedOrigin=await fetch(endpoint,{method:'POST',headers:{Authorization:`Bearer ${rw.token}`,Origin:'https://evil.invalid','Content-Type':'application/json'},body:'{}'});assert.equal(blockedOrigin.status,403);
 // Real OAuth discovery, dynamic registration, S256 PKCE exchange and replay rejection.
 let oauthBase,challenge,exchanges=0,refreshes=0;
 const oauthServer=http.createServer(async(req,res)=>{
  const u=new URL(req.url,oauthBase),json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
  if(u.pathname.startsWith('/.well-known/oauth-protected-resource'))return json({resource:oauthBase+'/mcp',authorization_servers:[oauthBase]});
  if(u.pathname==='/.well-known/oauth-authorization-server')return json({issuer:oauthBase,authorization_endpoint:oauthBase+'/authorize',token_endpoint:oauthBase+'/token',registration_endpoint:oauthBase+'/register',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none']});
  if(u.pathname==='/register'){let body='';for await(const b of req)body+=b;return json({...JSON.parse(body),client_id:'test-client'});}
  if(u.pathname==='/token'){let body='';for await(const b of req)body+=b;const params=new URLSearchParams(body),crypto=await import('node:crypto');if(params.get('grant_type')==='refresh_token'){assert.equal(params.get('refresh_token'),'fixture-refresh');refreshes++;}else{assert.equal(crypto.createHash('sha256').update(params.get('code_verifier')).digest('base64url'),challenge);assert.equal(params.get('code'),'test-code');exchanges++;}return json({access_token:'fixture-access',token_type:'Bearer',expires_in:3600,refresh_token:'fixture-refresh'});}
  if(u.pathname==='/mcp'){
   if(req.headers.authorization!=='Bearer fixture-access'){res.writeHead(401,{'WWW-Authenticate':`Bearer resource_metadata="${oauthBase}/.well-known/oauth-protected-resource"`});return res.end();}
   const s=analysisServer(),transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});res.on('close',()=>void s.close());await s.connect(transport);return transport.handleRequest(req,res);
  }
  res.writeHead(404);res.end();
 });await new Promise(resolve=>oauthServer.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>oauthServer.close(resolve)));oauthBase=`http://127.0.0.1:${oauthServer.address().port}`;process.env.AUTO_R_MCP_ALLOWED_ORIGINS+=','+oauthBase;process.env.AUTO_R_MCP_PUBLIC_URL='http://localhost:4186';
 let oauthConnection=await repo.saveConnection(principal,{name:'OAuth fixture',transport:'http',endpoint:oauthBase+'/mcp',authMode:'oauth',projectIds:[p.id]});oauthConnection=await service.testConnection(principal,oauthConnection.id);
 assert.equal(oauthConnection.status,'authorization-required');assert.ok(oauthConnection.authorizationUrl);assert.ok(!oauthConnection.secret&&!oauthConnection.oauth_state);
 const authorization=new URL(oauthConnection.authorizationUrl);challenge=authorization.searchParams.get('code_challenge');assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
 const {finishOAuth}=await import('../apps/api/src/services/mcp-oauth.mjs');await finishOAuth(authorization.searchParams.get('state'),'test-code');assert.equal(exchanges,1);await assert.rejects(finishOAuth(authorization.searchParams.get('state'),'test-code'),/过期|使用/);
 oauthConnection=await service.testConnection(principal,oauthConnection.id);assert.equal(oauthConnection.status,'ready');assert.equal(oauthConnection.tools.length,2);
 const provider=await(await import('../apps/api/src/services/mcp-oauth.mjs')).oauthProvider(await repo.connection(oauthConnection.id));await provider.saveTokens({access_token:'expired-fixture',refresh_token:'fixture-refresh',token_type:'Bearer'});
 oauthConnection=await service.testConnection(principal,oauthConnection.id);assert.equal(oauthConnection.status,'ready');assert.equal(refreshes,1);
 // Persist a native remote task ID, reconnect without submitting again, and cancel remotely.
 const {McpServer}=await import('@modelcontextprotocol/sdk/server/mcp.js');
 const {InMemoryTaskStore,InMemoryTaskMessageQueue}=await import('@modelcontextprotocol/sdk/experimental/tasks/stores/in-memory.js');
 const store=new InMemoryTaskStore(),queue=new InMemoryTaskMessageQueue();let submittedCount=0;
 t.after(()=>store.cleanup());
 const native=http.createServer(async(req,res)=>{
  const s=new McpServer({name:'native-task-fixture',version:'1'},{capabilities:{tasks:{requests:{tools:{call:{}}},cancel:{}}},taskStore:store,taskMessageQueue:queue});
  s.experimental.tasks.registerToolTask('delayed_analysis',{inputSchema:{}},{
   createTask:async(_,{taskStore})=>{submittedCount++;return {task:await taskStore.createTask({ttl:120000})};},
   getTask:async(_,{taskId,taskStore})=>taskStore.getTask(taskId),getTaskResult:async(_,{taskId,taskStore})=>taskStore.getTaskResult(taskId)
  });
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});res.on('close',()=>void s.close());await s.connect(transport);await transport.handleRequest(req,res);
 });await new Promise(resolve=>native.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>native.close(resolve)));
 const nativeUrl=`http://127.0.0.1:${native.address().port}/mcp`;process.env.AUTO_R_MCP_ALLOWED_ORIGINS+=','+new URL(nativeUrl).origin;
 let nc=await repo.saveConnection(principal,{name:'Native tasks',transport:'http',endpoint:nativeUrl,projectIds:[p.id]});nc=await service.testConnection(principal,nc.id);nc=await repo.approveTools(principal,nc.id,{revision:nc.revision,tools:[{name:'delayed_analysis',effect:'compute'}]});
 const nt=await service.submitAnalysis(principal,p.id,{kind:'external',connectionId:nc.id,tool:'delayed_analysis',arguments:{},requestKey:'native'});
 await service.executeMcpTask(await repo.claim());let waiting=await repo.task(principal,p.id,nt.id);assert.equal(waiting.status,'waiting',waiting.error);assert.ok(waiting.remote_task_id);assert.equal(submittedCount,1);
 await store.storeTaskResult(waiting.remote_task_id,'completed',{content:[{type:'resource',resource:{uri:'memory://result.csv',mimeType:'text/csv',text:'group,mean\nacid,60'}}],structuredContent:{mean:60}});
 await db.query("UPDATE mcp_tasks SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[nt.id]);await service.executeMcpTask(await repo.claim());const nativeDone=await repo.task(principal,p.id,nt.id);assert.equal(nativeDone.status,'completed',nativeDone.error);assert.equal(submittedCount,1);assert.equal(nativeDone.result.artifacts.length,2);
 const ct=await service.submitAnalysis(principal,p.id,{kind:'external',connectionId:nc.id,tool:'delayed_analysis',arguments:{},requestKey:'native-cancel'});await service.executeMcpTask(await repo.claim());await repo.cancel(principal,p.id,ct.id);await db.query("UPDATE mcp_tasks SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[ct.id]);await service.executeMcpTask(await repo.claim());const cancelled=await repo.task(principal,p.id,ct.id);assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.result.remoteCancellation,'confirmed');
 // Conversation routing uses approved tools and never puts full data rows into the model call.
 const {tryMcpChat,mcpConversationContext}=await import('../apps/api/src/services/mcp-chat.mjs');let calls=0;
 const routed=await tryMcpChat({id:'chat-fixture',projectId:p.id,message:'使用 MCP 分析数据，按 class 统计 yield，百分数',sequence:1},{chat:{jobs:[],files:[]},call:async prompt=>{calls++;assert.ok(!JSON.stringify(prompt).includes('"yield":40'));return calls===1?{action:'external',datasetId:d.id,toolId:`${c.id}:analyze_yields`,unit:'percent'}:{ready:true,argumentsJson:JSON.stringify({groupColumn:'class',valueColumn:'yield',unit:'percent'})};}});
 assert.ok(routed.mcpTaskId);await service.executeMcpTask(await repo.claim());assert.equal((await repo.task(principal,p.id,routed.mcpTaskId)).status,'completed');assert.ok((await mcpConversationContext(p.id)).some(x=>x.id===routed.mcpTaskId&&x.summary.includedRows===3));
 const taskCount=(await repo.tasks(principal,p.id)).length;let explainCalls=0;
 const explained=await tryMcpChat({projectId:p.id,message:'刚才平均产率是多少？只解释已有结果，不重跑分析。',sequence:2},{chat:{jobs:[{sequence:1,result:routed}],files:[]},call:async(prompt,schema)=>{explainCalls++;assert.equal(schema.name,'mcp_result_answer_v1');assert.equal(prompt.analyses[0].taskId,routed.mcpTaskId);assert.ok(JSON.stringify(prompt).length<5000);assert.equal(prompt.datasets,undefined);return {handled:true,answer:'根据已有分组均值回答，不重复计算。'};}});
 assert.equal(explainCalls,1);assert.match(explained.answer,/不重复计算/);assert.equal((await repo.tasks(principal,p.id)).length,taskCount);
 const declined=await tryMcpChat({projectId:p.id,message:'解释 MCP 不要执行统计',sequence:2},{chat:{jobs:[],files:[]},call:async()=>({action:'none'})});assert.equal(declined,null);
 await repo.revokeToken(principal,rw.id);await assert.rejects(call('list_projects'));assert.equal(await repo.authenticateToken(rw.token),null);
});
