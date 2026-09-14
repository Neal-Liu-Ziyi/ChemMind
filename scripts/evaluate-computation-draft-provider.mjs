import {mkdtemp,writeFile} from 'node:fs/promises';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {routeAgentModelProvider} from '../apps/api/src/services/model-provider-registry-service.mjs';
import {prepareComputationDraftContext} from '../apps/api/src/services/research-computation-draft-service.mjs';
import {computationDraftSchema,validateComputationDraft,checkComputationProgram} from '../apps/api/src/services/research-computation-draft-policy.mjs';
import {executeResearchComputation} from '../apps/api/src/services/research-computation-runtime.mjs';
import {COMPUTATION_VERSION,computationHash} from '../apps/api/src/services/research-computation-policy.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {evaluateComputationProgram,computationProgramCases} from '../apps/api/src/services/computation-program-evaluation.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Supply a project ID for configured provider routing only');
const destination=()=>{if(process.env.MODELING_AI_BASE_URL!=='https://model-provider.invalid')throw new Error('Evaluation destination changed');};destination();
const directory=await mkdtemp('runtime/evaluations/computation-draft-provider-'),reports=[];
await writeFile(`${directory}/program-cases.json`,JSON.stringify(computationProgramCases(),null,2));
try{
 for(const missing of [false,true]){
  const source={id:'points',kind:'synthetic-input',version:1,basis:'simulated',value:missing?{note:'No numerical observations were supplied.'}:{x:[0,1,2,3],y:[1,3,5,7]}},payload={expectedVersion:1,contextHash:'synthetic-context',sourceIds:['points'],goal:'Fit a least-squares line to the supplied synthetic points; preserve the source data.',method:'Linear OLS with intercept',expectedOutput:'A RESULT object with numeric slope and intercept; do not invent missing observations.',existingProgram:''};
  const prepared=prepareComputationDraftContext({version:1,requiresReview:false,automation:{pending:false},state:{status:'awaiting-data'},context:{project:{id:'EVAL',status:'active',program_status:'active',mode:'research'},contextHash:'synthetic-context',sourceOptions:[source]}},payload,{items:[],binding:{count:0}});
  const name=missing?'missing-data':'known-line';await writeFile(`${directory}/${name}-input.json`,JSON.stringify(prepared,null,2));
  destination();const generated=await generateWithConversationSupervisorModel({projectId,operation:'research-chat',context:prepared.context,outputSchema:computationDraftSchema,maxOutputTokens:6000,maxTotalTokens:20000,reasoningEffort:'low',signal:AbortSignal.timeout(120000),metadata:{evaluation:'synthetic-computation-draft',inputHash:computationHash(prepared.context)}},{routeProvider:async request=>{destination();const r=await routeAgentModelProvider(request);if(r.status==='selected'&&r.selectedProfile.protocol!=='openai-compatible-responses')throw new Error('Unexpected provider route');return r;}});
  await writeFile(`${directory}/${name}-model.json`,JSON.stringify({output:generated.output,usage:generated.usage,requestHash:generated.requestHash,responseHash:generated.responseHash,model:generated.modelRef},null,2));
  const suggestion=validateComputationDraft(generated.output),report={case:name,passed:false,suggestion,runs:[]};
  if(missing)report.passed=suggestion.definition===null&&suggestion.missingInputs.length>0;
  else if(suggestion.definition){
   await checkComputationProgram(suggestion.definition.program);
   report.programEvaluation=await evaluateComputationProgram(suggestion.definition);report.runs=report.programEvaluation.cases;report.passed=report.programEvaluation.passed;
  }
  reports.push(report);await writeFile(`${directory}/${name}-report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({directory,case:name,passed:report.passed}));
 }
 await writeFile(`${directory}/report.json`,JSON.stringify({reports,passed:reports.every(r=>r.passed),scope:'Synthetic development cases only; expected coefficients were used only after generation. No experiment or research plan was created.'},null,2));if(reports.some(r=>!r.passed))process.exitCode=1;
}finally{await closeDatabase();}
