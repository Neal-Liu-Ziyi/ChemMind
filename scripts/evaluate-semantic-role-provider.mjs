import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {semanticRoleContext,semanticRoleSchema,prepareSemanticRoleDrafts} from '../apps/api/src/services/semantic-role-drafts.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {routeAgentModelProvider} from '../apps/api/src/services/model-provider-registry-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),[projectId,replayFile]=process.argv.slice(2);
const tuple=d=>[d.subjectText.trim().toLowerCase().replace(/\s+/g,' '),d.statedRole,d.usageContext,d.assertion,d.origin];
function score(frozen,output){
 const prepared=prepareSemanticRoleDrafts(frozen.sources,output),cases=frozen.fixture.cases.map(c=>{const expected=c.expected.map(v=>JSON.stringify([v[0].trim().toLowerCase().replace(/\s+/g,' '),...v.slice(1)])),actual=prepared.drafts.filter(d=>d.evidence.sourceId===c.id).map(d=>JSON.stringify(tuple(d))),missing=expected.filter(v=>!actual.includes(v)),unexpected=actual.filter(v=>!expected.includes(v));return {id:c.id,passed:!missing.length&&!unexpected.length,missing,unexpected};});
 return {version:'semantic-role-evaluation-v1',passed:cases.every(c=>c.passed)&&!prepared.rejected.length,cases,...prepared,independentAcceptance:false};
}
try{
 if(!projectId)throw new Error('Supply a project ID for provider routing or --replay REPORT_JSON. Only synthetic source text is sent.');
 await mkdir('runtime/evaluations',{recursive:true});
 if(projectId==='--replay'){
  const report=JSON.parse(await readFile(replayFile,'utf8')),frozen=JSON.parse(await readFile(path.join(path.dirname(replayFile),'input.json'),'utf8'));
  if(hash(frozen)!==report.inputHash||hash(report.output)!==report.outputHash)throw new Error('Frozen semantic evaluation binding changed');
  const rescored=score(frozen,report.output),directory=await mkdtemp('runtime/evaluations/semantic-role-replay-');await writeFile(path.join(directory,'report.json'),JSON.stringify({...rescored,originalReport:replayFile,originalInputHash:report.inputHash,externalModelCalls:0},null,2));console.log(JSON.stringify({directory,passed:rescored.passed,cases:rescored.cases,rejected:rescored.rejected}));if(!rescored.passed)process.exitCode=1;
 }else{
  const checkDestination=()=>{if(String(process.env.MODELING_AI_BASE_URL||'').replace(/\/+$/,'')!=='https://model-provider.invalid')throw new Error('Configured destination differs from the authorized evaluation provider');};checkDestination();
  const fixturePath=replayFile||'tests/fixtures/semantic-role-cases.json',fixture=JSON.parse(await readFile(fixturePath,'utf8'));
  if(replayFile&&fixture.sourceKind!=='synthetic')throw new Error('Additional evaluation fixtures must explicitly contain synthetic text only');
  if(!Array.isArray(fixture.cases)||fixture.cases.some(c=>!Array.isArray(c.expected)||c.expected.some(v=>!Array.isArray(v)||v.length!==5||v.some(x=>typeof x!=='string'))))throw new Error('Invalid role reference tuples');
  const sources=fixture.cases.map(c=>({id:c.id,documentId:`DEV-${c.id}`,setId:'SYNTHETIC',chunkId:c.id,pages:[1],text:c.text})),context=semanticRoleContext(sources),codeFiles={};
  for(const file of ['apps/api/src/services/semantic-role-drafts.mjs','apps/api/src/services/evidence-context-policy.mjs','apps/api/src/services/chemical-entity-policy.mjs','scripts/evaluate-semantic-role-provider.mjs'])codeFiles[file]=createHash('sha256').update(await readFile(file)).digest('hex');
  const frozen={fixturePath,fixture,sources,context,outputSchema:semanticRoleSchema,codeFiles},inputHash=hash(frozen),directory=await mkdtemp('runtime/evaluations/semantic-role-provider-');await writeFile(path.join(directory,'input.json'),JSON.stringify(frozen,null,2));console.log(JSON.stringify({directory,state:'input-frozen',cases:fixture.cases.length}));
  try{
   const generated=await generateWithConversationSupervisorModel({projectId,operation:'research-chat',context,outputSchema:semanticRoleSchema,maxOutputTokens:8000,maxTotalTokens:24000,reasoningEffort:'low',signal:AbortSignal.timeout(120000),metadata:{evaluation:'synthetic-semantic-role-drafts',inputHash}},{routeProvider:async request=>{checkDestination();const route=await routeAgentModelProvider(request);if(route.status==='selected'&&route.selectedProfile?.protocol!=='openai-compatible-responses')throw new Error('Unexpected provider protocol');return route;}});
   const scored=score(frozen,generated.output),report={...scored,inputHash,outputHash:hash(generated.output),output:generated.output,model:generated.modelRef,providerProfileId:generated.providerProfileId,providerProfileVersion:generated.providerProfileVersion,usage:generated.usage,requestHash:generated.requestHash,responseHash:generated.responseHash};
   await writeFile(path.join(directory,'report.json'),JSON.stringify(report,null,2));await writeFile(path.join(directory,'report.md'),['# 语义角色草稿开发回归','',`场景通过 ${scored.cases.filter(c=>c.passed).length}/${scored.cases.length}；被来源校验拒绝的草稿 ${scored.rejected.length} 条。`,'','仅发送合成文本；模型角色判断仍未人工核验，不生成正式实验或结论，也不作为独立科学验收。','',...scored.cases.map(c=>`- ${c.id}：${c.passed?'通过':'未通过'}；漏提 ${c.missing.length}，不符预期 ${c.unexpected.length}。`),''].join('\n'));
   console.log(JSON.stringify({directory,passed:scored.passed,cases:scored.cases,rejected:scored.rejected,usage:generated.usage}));if(!scored.passed)process.exitCode=1;
  }catch(error){await writeFile(path.join(directory,'failure.json'),JSON.stringify({inputHash,message:error.message,code:error.code||null},null,2));throw error;}
 }
}finally{await closeDatabase();}
