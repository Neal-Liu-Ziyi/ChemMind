import {COMPUTATION_VERSION,computationHash} from './research-computation-policy.mjs';
import {executeResearchComputation} from './research-computation-runtime.mjs';
export const COMPUTATION_PROGRAM_CASES_VERSION='ols-program-cases-v1';
export const computationProgramCases=()=>[
 {id:'base-line',value:{x:[0,1,2,3],y:[1,3,5,7]},expected:{slope:2,intercept:1}},
 {id:'changed-line',value:{x:[0,1,2,3],y:[1,5,9,13]},expected:{slope:4,intercept:1}},
 {id:'negative-slope',value:{x:[-2,-1,0,1],y:[7,5,3,1]},expected:{slope:-2,intercept:3}},
 {id:'flat-outcome',value:{x:[0,1,2],y:[1,1,1]},expected:{slope:0,intercept:1}},
 {id:'mismatched-lengths',value:{x:[0,1,2,3],y:[1,3]},expected:null},
 {id:'missing-value',value:{x:[0,1,2],y:[1,null,5]},expected:null},
 {id:'constant-x',value:{x:[1,1,1],y:[1,2,3]},expected:null},
 {id:'empty-data',value:{x:[],y:[]},expected:null},
 {id:'single-point',value:{x:[1],y:[3]},expected:null},
 {id:'missing-column',value:{x:[0,1,2]},expected:null}
];
export function scoreComputationProgramOutput(fixture,output){
 if(fixture.expected)return ['slope','intercept'].every(k=>typeof output?.[k]==='number'&&Number.isFinite(output[k])&&Math.abs(output[k]-fixture.expected[k])<=1e-10*Math.max(1,Math.abs(fixture.expected[k])));
 return output?.status==='needs-input'&&Array.isArray(output.issues)&&output.issues.length>0&&output.issues.every(s=>typeof s==='string'&&s.trim())&&!['slope','intercept'].some(k=>typeof output[k]==='number');
}
export async function evaluateComputationProgram(definition,execute=executeResearchComputation){
 const cases=[];
 for(const fixture of computationProgramCases()){
  const source={id:'points',kind:'synthetic-input',version:1,basis:'simulated',value:fixture.value};
  try{const result=await execute({version:COMPUTATION_VERSION,projectId:'SYNTHETIC-COMPUTATION-EVAL',...definition,sources:[{id:'points',version:'1',hash:computationHash(source),value:source}]});cases.push({...fixture,passed:scoreComputationProgramOutput(fixture,result.output),result});}
  catch(error){cases.push({...fixture,passed:false,errorCode:error.code||'EXECUTION_FAILED'});}
 }
 return {version:COMPUTATION_PROGRAM_CASES_VERSION,programHash:computationHash(definition.program),cases,passed:cases.every(c=>c.passed),scope:'Known synthetic OLS contract, including explicit diagnostics for invalid inputs. Not independent scientific accuracy.'};
}
