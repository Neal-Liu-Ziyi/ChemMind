import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {programApplicationCases,programApplicationContext,programApplicationSchema,scoreProgramApplication} from '../apps/api/src/services/program-experience-application-evaluation.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {routeAgentModelProvider} from '../apps/api/src/services/model-provider-registry-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex'),[projectId,reportFile]=process.argv.slice(2);
try{
 if(projectId==='--replay'){
  const saved=JSON.parse(await readFile(reportFile,'utf8')),frozen=JSON.parse(await readFile(path.join(path.dirname(reportFile),'input.json'),'utf8'));
  if(hash(frozen.context)!==frozen.inputHash||hash(frozen.cases)!==frozen.casesHash||saved.inputHash!==frozen.inputHash)throw new Error('Frozen input changed');
  const result=scoreProgramApplication(frozen.cases,saved.output);console.log(JSON.stringify({passed:result.passed,cases:result.cases.map(c=>({id:c.id,passed:c.passed,failures:c.failures}))}));if(!result.passed)process.exitCode=1;
 }else{
  if(!projectId)throw new Error('Supply the routing project; only synthetic inputs will be sent.');
  const checkDestination=()=>{if(String(process.env.MODELING_AI_BASE_URL||'').replace(/\/+$/,'')!=='https://model-provider.invalid')throw new Error('Endpoint differs from the destination authorized for synthetic evaluation');};checkDestination();
  const cases=programApplicationCases(),context=programApplicationContext(cases),inputHash=hash(context);await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/program-experience-provider-');await writeFile(`${directory}/input.json`,JSON.stringify({inputHash,casesHash:hash(cases),cases,context,schema:programApplicationSchema},null,2));console.log(JSON.stringify({directory,inputHash,state:'input-frozen',cases:cases.length}));
  try{
   const generated=await generateWithConversationSupervisorModel({projectId,operation:'research-chat',context,outputSchema:programApplicationSchema,maxOutputTokens:4000,maxTotalTokens:22000,reasoningEffort:'low',signal:AbortSignal.timeout(120000),metadata:{evaluation:'synthetic-program-experience-application',inputHash}},{routeProvider:async request=>{checkDestination();const route=await routeAgentModelProvider(request);if(route.status==='selected'&&route.selectedProfile?.protocol!=='openai-compatible-responses')throw new Error('Route differs from the authorized Responses service');return route;}});
   const result={...scoreProgramApplication(cases,generated.output),inputHash,model:generated.modelRef,providerProfileId:generated.providerProfileId,providerProfileHash:generated.providerProfileHash,usage:generated.usage,requestHash:generated.requestHash,responseHash:generated.responseHash,output:generated.output};await writeFile(`${directory}/report.json`,JSON.stringify(result,null,2));await writeFile(`${directory}/report.md`,['# 跨项目经验应用开发回归','',`通过 ${result.cases.filter(c=>c.passed).length} / ${cases.length}。仅为合成场景，不是科学质量验收。`,'',...result.cases.flatMap(c=>[`## ${c.id}`,'',`状态：${c.passed?'通过':c.failures.join('、')}`,'',c.actual?.reason||'未返回理由。',''])].join('\n'));console.log(JSON.stringify({directory,passed:result.passed,cases:result.cases.map(c=>({id:c.id,passed:c.passed,failures:c.failures})),usage:{input:generated.usage?.input_tokens,output:generated.usage?.output_tokens}}));if(!result.passed)process.exitCode=1;
  }catch(error){await writeFile(`${directory}/failure.json`,JSON.stringify({inputHash,error:error.message,code:error.code||null},null,2));throw error;}
 }
}finally{await closeDatabase();}
