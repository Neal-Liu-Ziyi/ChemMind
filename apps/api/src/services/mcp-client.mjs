import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {CallToolResultSchema} from '@modelcontextprotocol/sdk/types.js';
import {allowedUrl,unseal,mcpError,digest,validateSchema} from './mcp-policy.mjs';
import {oauthProvider,oauthUrl} from './mcp-oauth.mjs';

export function stdioPresets(){const local={command:process.execPath,args:[new URL('../../../../services/mcp-analysis/server.mjs',import.meta.url).pathname]};return { 'example-analysis':local,...JSON.parse(process.env.AUTO_R_MCP_STDIO_PRESETS||'{}'),'local-analysis':local};}
export async function withMcpClient(connection,work,{signal}={}){
 const client=new Client({name:'chemmind-client',version:'1.0.0'},{capabilities:{}});let transport;
 if(connection.transport==='stdio'){
  const config=stdioPresets()[connection.endpoint];if(!config||!config.command?.startsWith('/')||!Array.isArray(config.args))throw mcpError('未注册有效的本地启动配置。');
  // No inherited API keys or shell; administrator-owned presets explicitly supply any needed env.
  transport=new StdioClientTransport({command:config.command,args:config.args,env:{PATH:'/usr/bin:/bin:/usr/local/bin',...config.env},stderr:'pipe',maxBufferSize:9_000_000});
  transport.stderr?.resume();
 }else{
  const url=allowedUrl(connection.endpoint),oauth=connection.auth_mode==='oauth',credential=oauth?'':await unseal(connection.secret);
  transport=new StreamableHTTPClientTransport(url,{...(oauth?{authProvider:await oauthProvider(connection)}:{}),requestInit:{headers:credential?{Authorization:`Bearer ${credential}`}:{},redirect:'error'},fetch:async(input,init)=>{
   const target=oauth?oauthUrl(String(input)):allowedUrl(String(input));if(!oauth&&target.origin!==url.origin)throw mcpError('MCP 连接不能跳转到其他来源。',403);
   return fetch(input,{...init,redirect:'error',signal:init?.signal&&signal?AbortSignal.any([init.signal,signal]):init?.signal||signal});
  },reconnectionOptions:{maxRetries:2,initialReconnectionDelay:500,maxReconnectionDelay:2000,reconnectionDelayGrowFactor:2}});
 }
 const abort=()=>void client.close().catch(()=>{});signal?.addEventListener('abort',abort,{once:true});
 try{signal?.throwIfAborted();await client.connect(transport,{timeout:15000});if(['autoresearch','chemmind'].includes(client.getServerVersion()?.name))throw mcpError('不能把 ChemMind MCP 再接回平台，以免形成递归调用。',403);return await work(client);}
 finally{signal?.removeEventListener('abort',abort);await client.close().catch(()=>{});}
}
async function listAllTools(client,signal){
 let cursor,tools=[],pages=0;do{const result=await client.listTools(cursor?{cursor}:undefined,{timeout:15000,signal});tools.push(...result.tools);cursor=result.nextCursor;if(++pages>10||tools.length>100)throw mcpError('服务工具超过 100 个，请缩小暴露范围。');}while(cursor);
 return tools.map(t=>{if(!/^[\w.-]{1,128}$/.test(t.name)||JSON.stringify(t).length>60000)throw mcpError('工具名称或定义大小不符合接入限制。');return {...t,fingerprint:digest({name:t.name,inputSchema:t.inputSchema,outputSchema:t.outputSchema,description:t.description,execution:t.execution})};});
}
export async function discoverTools(connection,{signal}={}){return withMcpClient(connection,client=>listAllTools(client,signal),{signal});}
export async function callExternal(connection,input,{signal,onprogress,onTask,remoteTaskId}={}){
 const saved=connection.tools.find(t=>t.name===input.tool),approval=connection.approvals[input.tool];
 if(!connection.enabled||!saved||!approval||approval.fingerprint!==input.fingerprint||saved.fingerprint!==input.fingerprint)throw mcpError('工具未授权或版本已变化，请重新发现并授权。',409);
 return withMcpClient(connection,async client=>{
  const fresh=await listAllTools(client,signal);const tool=fresh.find(t=>t.name===input.tool);
  if(!tool||tool.fingerprint!==input.fingerprint)throw mcpError('远端工具定义已变化，未执行。请重新发现并授权。',409);
  validateSchema(tool.inputSchema,input.arguments);
  const options={signal,onprogress,timeout:Math.min(3600000,Math.max(10000,Number(process.env.AUTO_R_MCP_TASK_TIMEOUT_MS)||900000)),resetTimeoutOnProgress:true,maxTotalTimeout:3600000};
  let result;try{
   if(remoteTaskId){
    const task=await client.experimental.tasks.getTask(remoteTaskId,{signal,timeout:15000});onprogress?.(task);
    if(task.status==='cancelled'||task.status==='failed'){const e=mcpError('远端任务已取消或失败。');e.remoteTerminal=true;throw e;}
    if(task.status!=='completed'){const e=mcpError(task.status==='input_required'?'远端任务等待输入，请在原服务处理后继续查询。':'远端任务仍在运行。');e.pending=true;throw e;}
    result=await client.experimental.tasks.getTaskResult(remoteTaskId,CallToolResultSchema,options);
   }else if(client.getServerCapabilities()?.tasks?.requests?.tools?.call&&['required','optional'].includes(tool.execution?.taskSupport)){
    for await(const message of client.experimental.tasks.callToolStream({name:input.tool,arguments:input.arguments},CallToolResultSchema,{...options,task:{}})){
     if(message.type==='taskCreated'){await onTask?.(message.task.taskId);onprogress?.(message.task);if(connection.transport==='http'&&onTask){const e=mcpError('远端已接收任务，将按任务编号查询结果。');e.pending=true;throw e;}}
     if(message.type==='taskStatus')onprogress?.(message.task);
     if(message.type==='result')result=message.result;
     if(message.type==='error')throw message.error;
    }
   }else result=await client.callTool({name:input.tool,arguments:input.arguments},CallToolResultSchema,options);
  }
  catch(e){e.dispatched=true;throw e;}
  if(!result)throw mcpError('远端没有返回分析结果。');
  if(JSON.stringify(result).length>8_000_000)throw mcpError('工具返回超过 8 MB。');
  if(result.isError)throw mcpError('外部工具报告执行失败；原始返回未作为研究结论发布。');
  if(tool.outputSchema){if(!result.structuredContent)throw mcpError('工具没有返回约定的结构化结果。');validateSchema(tool.outputSchema,result.structuredContent);}
  return {output:result,server:client.getServerVersion(),capabilities:client.getServerCapabilities()};
 },{signal});
}
export async function cancelRemoteTask(connection,id){return withMcpClient(connection,async client=>{if(!client.getServerCapabilities()?.tasks?.cancel)return false;const result=await client.experimental.tasks.cancelTask(id,{timeout:10000});return result.status==='cancelled';},{signal:AbortSignal.timeout(15000)});}
