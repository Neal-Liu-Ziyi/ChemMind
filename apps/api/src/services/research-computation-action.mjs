import {COMPUTATION_VERSION,computationHash,computationResult,validateComputationDefinition,validateComputationRequest} from './research-computation-policy.mjs';
import {executeResearchComputation} from './research-computation-runtime.mjs';
export const COMPUTATION_ACTION_VERSION='local-computation-action-v1';
export function computationOutcome(output){const needsInput=output?.status==='needs-input';const issues=needsInput&&Array.isArray(output.issues)?output.issues.filter(v=>typeof v==='string'&&v.trim()).slice(0,8).map(v=>v.length>1000?v.slice(0,1000)+'…（完整说明见输出）':v):[];return {status:needsInput?'needs-input':'output-produced',issues:needsInput?(issues.length?issues:['程序要求补充输入，请核对完整输出。']):[]};}
export function computationPlanningEvidence(action){const r=action.result;return {actionId:action.id,inputHash:r.inputHash,method:r.method,programHash:r.programHash,sourceBindings:r.sourceBindings,output:r.outputArtifact.bytes<=12000?r.output:null,outputOmitted:r.outputArtifact.bytes>12000,outputHash:r.outputArtifact.sha256,authority:'Derived calculation, not a measured observation or independently validated prediction.'};}
export function computationActionInput(state,context){
 const action=state?.nextAction;
 if(action?.kind!=='compute'||action.status!=='ready'||['blocked','stopped'].includes(state.status)||!action.computation)return null;
 const questions=state.questions.filter(q=>action.questionIds.includes(q.id)&&q.status==='open');
 const sources=action.sourceIds.map(id=>context.sourceOptions.find(s=>s.id===id));
 if(!questions.length||!sources.length||sources.some(s=>!s)||!context.project?.id||!context.contextHash)return null;
 try{
  const definition=validateComputationDefinition(action.computation);
  // Only server-provided current project sources supply values. Client plans
  // contain IDs and a program, never arbitrary claimed source snapshots.
  const request=validateComputationRequest({version:COMPUTATION_VERSION,projectId:context.project.id,...definition,sources:sources.map(s=>{const value=JSON.parse(JSON.stringify(s));return {id:s.id,version:String(s.version||s.sourceFingerprint||context.contextHash),hash:computationHash(value),value};})});
  const input={version:COMPUTATION_ACTION_VERSION,projectId:context.project.id,stageQuestion:state.stageQuestion,sourceContextHash:context.contextHash,questions:questions.map(q=>({id:q.id,text:q.text})),request,decisionRule:action.decisionRule,requiredInputs:action.requiredInputs};
  return {input,inputHash:computationHash(input)};
 }catch{return null;}
}
export async function computeResearchAction(input,options={}){
 if(input.version!==COMPUTATION_ACTION_VERSION||input.projectId!==input.request?.projectId)throw new Error('Invalid computation action');
 const result=await executeResearchComputation(input.request,options);
 const outcome=computationOutcome(result.output);
 return {...result,computationVersion:result.version,version:COMPUTATION_ACTION_VERSION,sourceContextHash:input.sourceContextHash,stageQuestion:input.stageQuestion,
  outcomeStatus:outcome.status,summary:outcome.status==='needs-input'?`计算输入检查未通过：${input.request.method}。请补充或修正输入后再计算。`:`计算程序已执行：${input.request.method}。请按判断规则核对输出；这不是新的实测结果。`,checks:[],gaps:[...outcome.issues.map(detail=>({code:'computation-input-required',sourceIds:input.request.sources.map(s=>s.id),detail})),{code:'computation-review-required',sourceIds:input.request.sources.map(s=>s.id),detail:'计算输出是派生结果，不代表方法正确、实验成功或独立验证。'}],nextAction:'ask-researcher',requiredInputs:outcome.issues.length?outcome.issues.join('；').slice(0,2000):input.decisionRule};
}
export function validateComputationActionResult(input,result){
 if(result?.version!==COMPUTATION_ACTION_VERSION||result.computationVersion!==COMPUTATION_VERSION||result.sourceContextHash!==input.sourceContextHash||result.projectId!==input.projectId||result.formalRecordsWritten!==false||result.scientificValidation!=='not-assessed'||result.runtime?.isolation!=='docker'||!/^sha256:[a-f0-9]{64}$/.test(result.runtime?.imageId||''))throw new Error('Computation result binding invalid');
 const expected=computationResult(input.request,result.outputArtifact?.text||'');
 if(result.outcomeStatus!==undefined&&result.outcomeStatus!==computationOutcome(expected.output).status)throw new Error('Computation outcome differs from its original output');
 for(const key of ['inputHash','programHash','sourceBindings','output','outputArtifact','authority'])if(computationHash(expected[key])!==computationHash(result[key]))throw new Error('Computation result differs from its original artifact');
 return true;
}
