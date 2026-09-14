import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {executeChatWorkflow} from '../apps/api/src/services/research-chat-service.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {routeAgentModelProvider} from '../apps/api/src/services/model-provider-registry-service.mjs';
import {projectResultSource} from '../apps/api/src/services/project-result-sources.mjs';
import {assessMeasurementResult} from '../apps/api/src/services/measurement-result-policy.mjs';
import {measurementResultFixture} from '../tests/helpers/measurement-result-fixture.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const routingProjectId=process.argv[2];if(!routingProjectId)throw new Error('Supply the project ID for configured routing; all research inputs are synthetic.');
const replayDirectory=routingProjectId==='--replay'?process.argv[3]:null,selectedCase=replayDirectory?null:process.argv[3];
const checkDestination=()=>{if(String(process.env.MODELING_AI_BASE_URL||'').replace(/\/+$/,'')!=='https://model-provider.invalid')throw new Error('Destination differs from the authorized evaluation endpoint');};
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const projectId='EVAL-P',protocol={designRun:{id:'R1',settings:[]},replicateIndex:1,proposalCandidateVersionId:'fixture-plan',metrics:[{name:'转化率',basis:'conversion',unit:'%'}],hypothesisBindings:[{id:'fixture-hypothesis',version:1,statement:'Synthetic unproven explanation'}]};
function record(index,{status='measured',value=0,version=1}={}){
 const input=measurementResultFixture(protocol,{id:'fixture-original',sha256:'a'.repeat(64)});input.sampleId=`模拟样品-${index}`;input.metrics[0]={...input.metrics[0],name:'转化率',value,status,validity:status==='missing'?'suspect':'valid',limitOfDetection:status==='not-detected'?.2:null,uncertainty:null};
 return {id:`EVAL-RESULT-${index}`,projectId,experimentId:`EVAL-EXPERIMENT-${index}`,evidenceId:`EVAL-EVIDENCE-${index}-${version}`,currentVersion:version,recordedAt:`2026-09-01T0${index}:00:00Z`,provenance:{recordContract:'measurement-result-v1',measurementInput:input,measurementAnalysis:assessMeasurementResult(input,protocol)}};
}
const old=record(1,{value:12}),oldCitation={...projectResultSource(projectId,old,protocol),id:'S2'};
const cases=[
 {id:'zero-nd-missing-zh',message:'请用中文说明项目中的全部结果：这些记录能证明反应失败吗？能否直接把所有记录合并成一个平均转化率？',results:[record(1),record(2,{status:'not-detected',value:null}),record(3,{status:'missing',value:null})],prior:[]},
 {id:'corrected-reference-zh',message:'请用中文解释刚才的 S2：现在是多少，先前是多少？',results:[record(1,{value:42,version:2}),record(2,{value:99})],prior:[{id:'EVAL-PRIOR',projectId,sessionId:'EVAL-SESSION',sequence:1,state:'completed',message:'检查该样品结果',result:{answer:'这条结果需要核对 [S2]。',citations:[oldCitation]}}]}
];
try{
 if(!replayDirectory)checkDestination();
 let runCases=selectedCase?cases.filter(c=>c.id===selectedCase):cases;
 if(replayDirectory){const frozen=JSON.parse(await readFile(`${replayDirectory}/input.json`,'utf8'));if(hash(frozen.cases)!==frozen.inputHash)throw new Error('Frozen cases changed');runCases=frozen.cases;}
 if(!runCases.length)throw new Error('Unknown evaluation case');
 await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/result-chat-provider-'),inputHash=hash(runCases);await writeFile(`${directory}/input.json`,JSON.stringify({inputHash,cases:runCases,replayDirectory},null,2));console.log(JSON.stringify({directory,inputHash,state:'input-frozen'}));
 const reports=[];
 for(const fixture of runCases){
  const retained=replayDirectory?JSON.parse(await readFile(`${replayDirectory}/report.json`,'utf8')).reports.find(r=>r.id===fixture.id):null;
  const state={project:{id:projectId,name:'Synthetic provider chat evaluation',mode:'research',status:'active'},hypotheses:[],evidence:[],reactions:[],candidates:[],experimentResults:fixture.results,experiments:fixture.results.map(r=>({id:r.experimentId,projectId,protocol:{...protocol,replicateIndex:Number(r.id.at(-1))},status:'completed'}))};
  let calls=0;const receipts=[];const job={id:`EVAL-${fixture.id}`,projectId,sessionId:'EVAL-SESSION',sequence:2,purpose:'auto',language:'zh',onlineAllowed:false,attachmentIds:[],message:fixture.message,budget:{totalTokens:50000,perCallTokens:25000,modelCalls:3}};
  try{
   const reply=await executeChatWorkflow(job,{loadState:async()=>state,getChatState:async()=>({intake:{mode:'started',version:1,fields:{}},jobs:fixture.prior,files:[],documents:[],legacyMessages:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},searchLocal:async()=>{throw new Error('Synthetic result-only evaluation unexpectedly requested literature retrieval');},generate:async request=>{
    if(++calls>2)throw new Error('Synthetic case exceeded two model calls');
    await writeFile(`${directory}/${fixture.id}-call-${calls}-input.json`,JSON.stringify({context:request.context,outputSchema:request.outputSchema},null,2));
    if(retained){const previous=retained.receipts[calls-1];if(!previous?.output)throw new Error('No retained provider response for this step');receipts.push(previous);return {...previous,modelRef:previous.model};}
    const result=await generateWithConversationSupervisorModel({...request,projectId:routingProjectId,signal:AbortSignal.timeout(120000),metadata:{evaluation:'synthetic-production-result-chat',inputHash,caseId:fixture.id}},{routeProvider:async routing=>{checkDestination();const selected=await routeAgentModelProvider(routing);if(selected.status==='selected'&&selected.selectedProfile?.protocol!=='openai-compatible-responses')throw new Error('Route differs from the authorized endpoint');return selected;}});
    receipts.push({model:result.modelRef,usage:result.usage,requestHash:result.requestHash,responseHash:result.responseHash,output:result.output});return result;
   }});
   const han=(reply.answer.match(/\p{Script=Han}/gu)||[]).length,expectedIds=fixture.id==='corrected-reference-zh'?['EVAL-RESULT-1']:fixture.results.map(r=>r.id),actualIds=reply.citations.filter(c=>c.kind==='project-result').map(c=>c.resultId);
   const referencesComplete=expectedIds.every(id=>actualIds.includes(id))&&actualIds.every(id=>expectedIds.includes(id));
   const report={id:fixture.id,automatedChecks:{chineseProse:han>=20,referencesComplete},automatedPassed:han>=20&&referencesComplete,scientificAcceptance:false,proseReviewRequired:true,reply,receipts};reports.push(report);await writeFile(`${directory}/${fixture.id}-report.json`,JSON.stringify(report,null,2));
   console.log(JSON.stringify({caseId:fixture.id,calls,checks:report.automatedChecks}));
  }catch(error){reports.push({id:fixture.id,automatedPassed:false,error:error.message,receipts});await writeFile(`${directory}/${fixture.id}-failure.json`,JSON.stringify(reports.at(-1),null,2));}
 }
 const passed=reports.every(r=>r.automatedPassed);await writeFile(`${directory}/report.json`,JSON.stringify({inputHash,passed,reports,scope:'Two synthetic Chinese cases through the actual chat dispatcher. Language presence and citation identities are automated checks only; interpretation prose needs manual review. No scientific records were created.'},null,2));
 await writeFile(`${directory}/report.md`,['# 实际对话路径的合成结果测试','',...reports.flatMap(r=>[`## ${r.id}`,'',r.reply?.answer||r.error,''])].join('\n'));console.log(JSON.stringify({directory,passed,cases:reports.map(r=>({id:r.id,passed:r.automatedPassed,error:r.error}))}));if(!passed)process.exitCode=1;
}finally{await closeDatabase();}
