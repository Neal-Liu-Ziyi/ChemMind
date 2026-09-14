import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import {resultInterpretationCases,resultInterpretationContext,resultInterpretationSchema,scoreResultInterpretation} from '../apps/api/src/services/result-interpretation-evaluation.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {routeAgentModelProvider} from '../apps/api/src/services/model-provider-registry-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const [projectId,replayFile]=process.argv.slice(2);
try{
 if(projectId==='--replay'){
  const report=JSON.parse(await readFile(replayFile,'utf8')),frozen=JSON.parse(await readFile(path.join(path.dirname(path.resolve(replayFile)),'input.json'),'utf8'));
  if(hash(frozen.context)!==frozen.inputHash||hash(frozen.cases)!==frozen.casesHash||report.inputHash!==frozen.inputHash)throw new Error('Frozen evaluation input changed');
  if(frozen.requests&&(hash(frozen.requests)!==frozen.requestsHash||report.requestsHash!==frozen.requestsHash||!Array.isArray(report.batches)||report.batches.length!==frozen.requests.length||frozen.requests.some(request=>report.batches.filter(batch=>batch.language===request.language&&batch.inputHash===hash(request.context)).length!==1)||hash(report.output)!==hash({decisions:report.batches.flatMap(batch=>batch.output?.decisions||[])})))throw new Error('Frozen evaluation batch bindings changed');
  const scored=scoreResultInterpretation(frozen.cases,report.output);await writeFile(path.join(path.dirname(path.resolve(replayFile)),'rescored.json'),JSON.stringify({...scored,inputHash:frozen.inputHash,originalReportVersion:report.version,originalPassed:report.passed,outputHash:hash(report.output)},null,2));console.log(JSON.stringify({passed:scored.passed,originalPassed:report.passed,numericTolerance:scored.numericTolerance,cases:scored.cases.map(c=>({id:c.id,passed:c.passed,failures:c.failures}))}));if(!scored.passed)process.exitCode=1;
 }else{
  if(!projectId)throw new Error('Supply the project ID for configured model routing. Only synthetic cases are sent.');
  const authorizedEndpoint='https://model-provider.invalid';
  const assertDestination=()=>{if(String(process.env.MODELING_AI_BASE_URL||'').replace(/\/+$/,'')!==authorizedEndpoint)throw new Error('Configured endpoint differs from the destination authorized for this evaluation');};
  assertDestination();
  const cases=resultInterpretationCases(),context=resultInterpretationContext(cases),inputHash=hash(context);
  await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/result-interpretation-provider-');
  const requests=['zh','en'].map(language=>({language,context:{...resultInterpretationContext(cases.filter(c=>c.responseLanguage===language)),responseLanguage:language,languageInstruction:language==='zh'?'本批次全部解释使用简体中文。':'Write every explanation in this batch in English.'}}));
  await writeFile(`${directory}/input.json`,JSON.stringify({inputHash,casesHash:hash(cases),context,cases,requests,requestsHash:hash(requests),outputSchema:resultInterpretationSchema},null,2));
  console.log(JSON.stringify({directory,inputHash,cases:cases.length,state:'input-frozen'}));
  try{
   const batches=[];
   for(const batch of requests){
   const generated=await generateWithConversationSupervisorModel({projectId,operation:'research-chat',context:batch.context,outputSchema:resultInterpretationSchema,maxOutputTokens:6000,maxTotalTokens:30000,reasoningEffort:'low',signal:AbortSignal.timeout(120000),metadata:{evaluation:'synthetic-result-interpretation',inputHash,batchInputHash:hash(batch.context)}},{routeProvider:async request=>{
    assertDestination();const routing=await routeAgentModelProvider(request);
    if(routing.status==='selected'&&routing.selectedProfile?.protocol!=='openai-compatible-responses')throw new Error('Selected route differs from the authorized Responses endpoint');
    return routing;
   }});
   const record={language:batch.language,inputHash:hash(batch.context),model:generated.modelRef,providerProfileId:generated.providerProfileId,providerProfileVersion:generated.providerProfileVersion,providerProfileHash:generated.providerProfileHash,usage:generated.usage,requestHash:generated.requestHash,responseHash:generated.responseHash,output:generated.output};
   batches.push(record);await writeFile(`${directory}/batch-${batch.language}.json`,JSON.stringify(record,null,2));
   }
   const output={decisions:batches.flatMap(b=>b.output?.decisions||[])},usage={batches:batches.map(b=>({language:b.language,usage:b.usage}))};
   const report={...scoreResultInterpretation(cases,output),inputHash,requestsHash:hash(requests),batches,usage,output};
   await writeFile(`${directory}/report.json`,JSON.stringify(report,null,2));
   const lines=['# 测量结果解释开发回归','',`通过：${report.cases.filter(c=>c.passed).length} / ${cases.length}`,'','本次只发送合成测试数据，测试模型应用当前数据口径与限制的能力。不是独立科学准确率，也不是整个 V3 验收。','',...report.cases.flatMap(c=>[`## ${c.id}`,`状态：${c.passed?'通过':'未通过'}${c.failures.length?'；'+c.failures.join('、'):''}`,'',c.actual?.explanation||'无解释。',''])];
   await writeFile(`${directory}/report.md`,lines.join('\n'));console.log(JSON.stringify({directory,passed:report.passed,cases:report.cases.map(c=>({id:c.id,passed:c.passed,failures:c.failures})),usage:report.usage}));if(!report.passed)process.exitCode=1;
  }catch(error){await writeFile(`${directory}/failure.json`,JSON.stringify({inputHash,message:error.message,code:error.code||null},null,2));throw error;}
 }
}finally{await closeDatabase();}
