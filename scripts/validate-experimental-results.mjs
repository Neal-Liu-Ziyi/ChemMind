// Read-only validation of an explicitly selected saved dataset and task. No model calls.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import * as repo from '../apps/api/src/repositories/mcp-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {adminPrincipal} from '../apps/api/src/services/mcp-policy.mjs';
import {analyzeExperiments} from '../apps/api/src/services/experimental-results.mjs';
import {handleMcpRoutes} from '../apps/api/src/routes/mcp-routes.mjs';
import {mcpConversationContext,tryMcpChat} from '../apps/api/src/services/mcp-chat.mjs';
const [projectId,datasetId,taskId]=process.argv.slice(2);
try{
 if(!projectId||!datasetId||!taskId)throw new Error('Provide PROJECT_ID DATASET_ID TASK_ID.');
 const principal=adminPrincipal(process.env.AUTO_R_LOGIN_USERNAME||'researcher1');
 const dataset=await repo.dataset(principal,projectId,datasetId),task=await repo.task(principal,projectId,taskId),report=analyzeExperiments(dataset.data);
 assert.equal(task.status,'completed');assert.equal(task.result.totalRows,report.totalRows);assert.equal(task.result.includedRows,report.includedRows);
 assert.equal(task.result.artifacts.length,4);
 for(const file of task.result.artifacts){const artifact=await repo.artifact(principal,projectId,file.id);assert.ok(artifact.contents.length>50);}
 await assert.rejects(repo.dataset({id:'test',project_ids:['unrelated'],scopes:['read']},projectId,datasetId));
 assert.ok((await mcpConversationContext(projectId)).some(t=>t.id===taskId&&t.summary?.totalRows===report.totalRows));
 const get=async suffix=>{
  const url=new URL(`http://localhost/api/mcp/projects/${projectId}/experiments/${datasetId}${suffix}`);let status,headers,body;
  await handleMcpRoutes({method:'GET'}, {writeHead:(s,h)=>{status=s;headers=h;},end:v=>{body=v;}},url,{username:principal.id.slice(6)});
  assert.equal(status,200,String(body));return {body,headers};
 };
 const overview=JSON.parse((await get('')).body);assert.equal(overview.report.totalRows,report.totalRows);
 const group=report.comparisons[0];const exported=await get(`/export?format=heatmap&group=${group.id}`);assert.match(exported.body,/<svg/);assert.match(exported.headers['Content-Disposition'],/attachment/);
 const details=JSON.parse((await get(`/records?plate=${group.plate}&page=0`)).body);assert.ok(details.records.length);assert.ok(details.records[0].molecules[0].svg);
 const csv=await get(`/export?format=csv&plate=${group.plate}`);assert.match(csv.body,/sourceSheet/);
 let modelInput;
 const reply=await tryMcpChat({projectId,message:`[experiment-feedback:${datasetId}:${group.id}] 请根据实验数据分析结果建议下一轮实验`,language:'zh'}, {chat:{jobs:[]},call:async(input)=>{modelInput=input;return {answer:'测试：保持固定底物，仅讨论后续实验。'};}});
 assert.equal(modelInput.dataset.sha256,dataset.sha256);assert.deepEqual(modelInput.group.substrates,group.substrates);assert.equal(modelInput.group.count,group.count);assert.equal(reply.experimentalDatasetId,datasetId);
 await mkdir('output/experimental-results',{recursive:true});
 await writeFile(`output/experimental-results/${dataset.data[0].family}-conditions.svg`,exported.body);
 await writeFile(`output/experimental-results/${dataset.data[0].family}-validation.json`,JSON.stringify({projectId,datasetId,taskId,totalRows:report.totalRows,includedRows:report.includedRows,checks:['completed persistent task','artifact contents','cross-project rejection','HTTP route report/details/download','project conversation context','fixed-substrate feedback mapping (mock model, no remote call)']},null,2));
 console.log(JSON.stringify({projectId,total:report.totalRows,included:report.includedRows,checks:'passed; feedback model mocked'}));
}finally{await closeDatabase();}
