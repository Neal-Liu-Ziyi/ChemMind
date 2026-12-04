import * as repo from '../repositories/mcp-repository.mjs';
import {adminPrincipal,mcpError,safeError,digest} from '../services/mcp-policy.mjs';
import {testConnection,submitAnalysis,availableTools,recordOptimizationFeedback} from '../services/mcp-service.mjs';
import {parseMcpDataset} from '../services/mcp-dataset.mjs';
import {stdioPresets} from '../services/mcp-client.mjs';
import {checkMcpOrigin,platformTools} from '../services/mcp-server.mjs';
import {query} from '../repositories/database.mjs';
import {finishOAuth} from '../services/mcp-oauth.mjs';
import {enableLocalAnalysis} from '../services/mcp-setup.mjs';
import {analyzeExperiments,depictExperiment,heatmapSvg,scopeSvg,experimentsCsv} from '../services/experimental-results.mjs';
import {optimizationCatalogue} from '../services/bayesian-optimization.mjs';
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
async function body(req){let size=0;const parts=[];for await(const b of req){size+=b.length;if(size>15_000_000)throw mcpError('请求过大。',413);parts.push(b);}try{return JSON.parse(Buffer.concat(parts).toString()||'{}');}catch{throw mcpError('JSON 格式无效。');}}
export async function handleMcpRoutes(req,res,url,user){
 if(!url.pathname.startsWith('/api/mcp/'))return false;
 // The account gateway has already selected an isolated research workspace.
 // This principal owns only that workspace; it grants no platform account privileges.
 const principal=adminPrincipal(user.username);
 try{
  if(!['GET','POST'].includes(req.method))throw mcpError('不支持的方法。',405);
  if(req.method==='POST')checkMcpOrigin(req);
  const input=req.method==='POST'?await body(req):{},parts=url.pathname.slice('/api/mcp/'.length).split('/').map(decodeURIComponent);
  let result;
  if(parts[0]==='oauth'&&parts[1]==='callback'&&req.method==='GET'){await finishOAuth(url.searchParams.get('state'),url.searchParams.get('code'));res.writeHead(303,{Location:'/v2/mcp','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();return true;}
  else if(parts[0]==='overview'&&req.method==='GET')result={projects:await repo.projects(principal),connections:await repo.connections(),tokens:await repo.tokens(),presets:Object.keys(stdioPresets()),endpoint:process.env.AUTO_R_WORKSPACE_ENDPOINT||'/mcp',tools:platformTools.map(t=>({name:t.name,description:t.description,write:!!t.write})),allowedOrigins:(process.env.AUTO_R_MCP_ALLOWED_ORIGINS||'').split(',').filter(Boolean),mode:'private-workspace-owner'};
  else if(parts[0]==='connections'&&req.method==='POST'){
   if(!parts[1])result=await repo.saveConnection(principal,input);
   else if(parts[2]==='discover')result=await testConnection(principal,parts[1]);
   else if(parts[2]==='approve')result=await repo.approveTools(principal,parts[1],input);
   else throw mcpError('未知连接操作。',404);
  }else if(parts[0]==='tokens'&&req.method==='POST'){
   if(!parts[1])result=await repo.createToken(principal,input);else if(parts[2]==='revoke'){await repo.revokeToken(principal,parts[1]);result={revoked:true};}else throw mcpError('未知令牌操作。',404);
  }else if(parts[0]==='projects'&&parts[1]){
   const projectId=parts[1];await repo.projectAccess(principal,projectId,req.method==='POST');
   if(parts[2]==='enable-local-analysis'&&req.method==='POST')result=await enableLocalAnalysis(principal,projectId);
   else if(parts[2]==='experiments'){
    if(req.method==='POST'&&parts[3]&&parts[4]==='optimization'&&parts[5]==='feedback'){
     result=await recordOptimizationFeedback(principal,projectId,parts[3],input);
    }else if(req.method==='POST'&&['preview','import'].includes(parts[3])){
     const parsed=await parseMcpDataset(input,{experimental:true}),report=analyzeExperiments(parsed.rows);
     if(parts[3]==='preview')result={report,provenance:parsed.provenance};
     else{
      const d=await repo.addExperimentalDataset(principal,projectId,{name:input.filename,...parsed});
      const task=await submitAnalysis(principal,projectId,{kind:'experimental',datasetId:d.id,requestKey:`experimental:${d.id}`});
      result={dataset:d,task,report};
     }
    }else if(req.method==='GET'&&parts[3]){
     const d=await repo.dataset(principal,projectId,parts[3]);
     if(d.provenance?.kind!=='experimental-results')throw mcpError('请选择实验汇总数据。');
     if(parts[4]==='optimization')result=optimizationCatalogue(d);
     else{
     const report=analyzeExperiments(d.data),plate=url.searchParams.get('plate'),rows=plate?d.data.filter(r=>r.plate===plate):d.data;
     if(parts[4]==='export'){
      const format=url.searchParams.get('format');let contents,type,name;
      if(format==='csv'){contents=experimentsCsv(rows);type='text/csv';name='experimental-results.csv';}
      else if(format==='heatmap'){contents=heatmapSvg(report.comparisons.find(g=>g.id===url.searchParams.get('group')));type='image/svg+xml';name='condition-comparison.svg';}
      else if(format==='scope'){contents=await scopeSvg(rows);type='image/svg+xml';name='substrate-scope.svg';}
      else throw mcpError('不支持的导出格式。');
      res.writeHead(200,{'Content-Type':type,'Content-Disposition':`attachment; filename="${name}"`,'Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(contents);return true;
     }else if(parts[4]==='records'){
      const page=Math.max(0,Number(url.searchParams.get('page'))||0),start=Math.floor(page)*12;
      result={total:rows.length,records:await Promise.all(rows.slice(start,start+12).map(depictExperiment))};
     }else result={dataset:{id:d.id,name:d.name,provenance:d.provenance},report,heatmaps:Object.fromEntries(report.comparisons.map(g=>[g.id,heatmapSvg(g)]))};
     }
    }else throw mcpError('未知实验结果操作。',404);
   }else if(parts[2]==='datasets'){
    if(req.method==='GET')result={datasets:await repo.datasets(principal,projectId)};
    else if(parts[3]==='preview'){const parsed=await parseMcpDataset(input);result={sheets:parsed.sheets.map(s=>({...s,rows:s.rows?.slice(0,5)}))};}
    else if(parts[3]==='import'){const parsed=await parseMcpDataset(input),sheet=parsed.sheets.find(s=>s.sheet===input.sheet);if(!sheet||sheet.error||!sheet.rows?.length)throw mcpError(sheet?.error||'请选择有数据的工作表。');result=await repo.addDataset(principal,projectId,{name:`${input.filename} / ${sheet.sheet}`,rows:sheet.rows,provenance:{filename:input.filename,sheet:sheet.sheet,headerRow:input.headerRow||1,fileHash:digest(Buffer.from(input.base64,'base64')),notes:sheet.notes}});}
    else result=await repo.addDataset(principal,projectId,input);
   }else if(parts[2]==='tools'&&req.method==='GET')result={tools:await availableTools(principal,projectId)};
   else if(parts[2]==='tasks'){
    if(req.method==='GET')result=parts[3]?await repo.task(principal,projectId,parts[3]):{tasks:await repo.tasks(principal,projectId)};
    else if(parts[4]==='cancel')result=await repo.cancel(principal,projectId,parts[3]);
    else if(!parts[3])result=await submitAnalysis(principal,projectId,input);else throw mcpError('未知任务操作。',404);
   }else if(parts[2]==='artifacts'&&req.method==='GET'){
    if(!parts[3])result={artifacts:await repo.artifacts(principal,projectId)};
    else{const a=await repo.artifact(principal,projectId,parts[3]);res.writeHead(200,{'Content-Type':a.media_type,'Content-Disposition':`attachment; filename="${a.name.replace(/[^\w.-]/g,'_')}"`,'Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(a.contents);return true;}
   }else if(parts[2]==='audit'&&req.method==='GET')result={events:(await query('SELECT action,detail,created_at FROM mcp_audit WHERE project_id=$1 ORDER BY id DESC LIMIT 100',[projectId])).rows};
   else throw mcpError('未知 MCP 项目操作。',404);
  }else throw mcpError('未知 MCP 操作。',404);
  json(res,200,result);
 }catch(e){json(res,e.status||500,{error:safeError(e)});}
 return true;
}
