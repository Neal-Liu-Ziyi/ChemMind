export const RESEARCH_DESIGN_VERSION='research-design-v1';
const string={type:'string',maxLength:1200};
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const experimentalDesignSchema=object({
 factors:{type:'array',minItems:1,maxItems:4,items:object({name:{type:'string',maxLength:120},levels:{type:'array',minItems:1,maxItems:6,items:{type:'string',maxLength:240}}})},
 runs:{type:'array',minItems:1,maxItems:64,items:object({id:{type:'string',maxLength:40},role:{type:'string',enum:['baseline','test','control']},settings:{type:'array',minItems:1,maxItems:4,items:object({factor:{type:'string',maxLength:120},value:{type:'string',maxLength:240}})},replicates:{type:'integer',minimum:1,maximum:20}})},
 fixedConditions:{type:'array',minItems:1,maxItems:12,items:string},randomization:string,blocking:string,
 adaptiveRule:{anyOf:[{type:'null'},object({trigger:string,nextBatchRule:string,maxAdditionalRuns:{type:'integer',minimum:1,maximum:100}})]},
 maxRuns:{type:'integer',minimum:1,maximum:200},maxDurationHours:{anyOf:[{type:'null'},{type:'number',exclusiveMinimum:0,maximum:10000}]}
});
export const experimentalMetricsSchema={type:'array',minItems:1,maxItems:6,items:object({name:{type:'string',maxLength:160},basis:{type:'string',enum:['conversion','analytical-yield','isolated-yield','selectivity','rate','other']},unit:{type:'string',maxLength:80},method:string,calibration:string,goal:{type:'string',enum:['maximize','minimize','target','discriminate']},target:{type:'string',maxLength:240}})};
const value=(v,max=1200)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/^(unknown|tbd|not specified|not provided|待定|未知|未明确|未提供|待核查)$/i.test(v.trim());
const list=(v,max=12)=>Array.isArray(v)&&v.length>0&&v.length<=max&&v.every(s=>value(s));
const modes=['reaction-optimization','reaction-discovery','mechanism'];
export const minimumHypothesesForResearchMode=mode=>modes.includes(mode)?(mode==='mechanism'?2:1):null;
const nonblank=items=>Array.isArray(items)?items.filter(v=>typeof v!=='string'||v.trim()!==''):items;
export function normalizeExperimentalDesign(input){
 const next={...input};for(const key of ['controls','prerequisites','stopConditions','safetyBoundaries'])next[key]=nonblank(next[key]);
 if(next.design){next.design={...next.design,fixedConditions:nonblank(next.design.fixedConditions),factors:Array.isArray(next.design.factors)?next.design.factors.map(f=>f&&typeof f==='object'?{...f,levels:nonblank(f.levels)}:f):next.design.factors};}
 return next;
}

// Structural and resource checks. Passing does not establish chemical
// feasibility, identifiability of a model, or safety of a physical experiment.
export function checkExperimentalDesign(input){
 const {researchMode,strategy,strategyRationale,design,metrics,controls,decisionCriteria,hypothesisIds,prerequisites=[],stopConditions=[],modeRationale,safetyBoundaries=[]}=normalizeExperimentalDesign(input);
 const findings=[];const add=(code,field)=>findings.push({code,field});
 const hypothesisBindings=Array.isArray(hypothesisIds)?hypothesisIds:[];
 if(!modes.includes(researchMode))add('MODE_REQUIRED','researchMode');
 if(!['single-factor','factorial','adaptive','replication'].includes(strategy))add('CONCRETE_STRATEGY_REQUIRED','strategy');
 if(!value(strategyRationale)||!value(modeRationale))add('STRATEGY_RATIONALE_REQUIRED','strategyRationale');
 if(!design||typeof design!=='object'){add('DESIGN_REQUIRED','design');return {version:RESEARCH_DESIGN_VERSION,status:'incomplete',findings};}
 const factors=Array.isArray(design.factors)?design.factors:[],runs=Array.isArray(design.runs)?design.runs:[];
 if(!factors.length||factors.length>4||factors.some(f=>!f||!value(f.name,120)||!list(f.levels,6)||f.levels.some(l=>l.length>240)||new Set(f.levels).size!==f.levels.length)||new Set(factors.map(f=>f?.name)).size!==factors.length)add('FACTORS_INVALID','design.factors');
 if(strategy==='single-factor'&&(factors.length!==1||factors[0]?.levels?.length<2))add('SINGLE_FACTOR_SCOPE_INVALID','design.factors');
 if(strategy==='factorial'&&(factors.length<2||factors.some(f=>!Array.isArray(f?.levels)||f.levels.length<2)))add('FACTORIAL_SCOPE_INVALID','design.factors');
 const names=factors.map(f=>f?.name),signature=settings=>JSON.stringify(names.map(name=>settings.find(s=>s.factor===name)?.value));
 if(!runs.length||runs.length>64||new Set(runs.map(r=>r?.id)).size!==runs.length)add('RUNS_INVALID','design.runs');
 if(!runs.some(r=>r&&['baseline','control'].includes(r.role)))add('BASELINE_OR_CONTROL_RUN_REQUIRED','design.runs');
 let totalRuns=0,testRuns=0;const combinations=new Set(),factorialCombinations=new Set();
 for(const run of runs){
  if(!run||!value(run.id,40)||!['baseline','test','control'].includes(run.role)||!Number.isInteger(run.replicates)||run.replicates<1||run.replicates>20){add('RUN_ID_OR_REPLICATION_INVALID','design.runs');continue;}
  totalRuns+=run.replicates;
  if(!Array.isArray(run.settings)||run.settings.length!==factors.length||new Set(run.settings.map(s=>s?.factor)).size!==factors.length||run.settings.some(s=>!s||!names.includes(s.factor)||!value(s.value,240)||run.role!=='control'&&!factors.find(f=>f.name===s.factor)?.levels?.includes(s.value))){add('RUN_SETTINGS_INVALID',`design.runs.${run.id}`);continue;}
  // Baseline/control groups are still one declared factor combination. They
  // must participate in factorial coverage even though they are excluded from
  // the test-run count used for replication checks.
  if(run.settings.every(s=>factors.find(f=>f.name===s.factor)?.levels.includes(s.value)))factorialCombinations.add(signature(run.settings));
  if(run.role!=='control'){combinations.add(signature(run.settings));testRuns+=run.replicates;}
 }
 if(strategy==='factorial'&&!findings.some(f=>['FACTORS_INVALID','FACTORIAL_SCOPE_INVALID','RUN_SETTINGS_INVALID'].includes(f.code))){
  const expected=factors.reduce((n,f)=>n*f.levels.length,1);if(factorialCombinations.size!==expected)add('FACTORIAL_COMBINATIONS_MISSING','design.runs');
 }
 if(strategy==='single-factor'&&combinations.size<2)add('COMPARISON_MISSING','design.runs');
 if(strategy==='replication'&&(combinations.size!==1||testRuns<2))add('REPLICATION_DESIGN_INVALID','design.runs');
 if(!list(design.fixedConditions)||!value(design.randomization)||!value(design.blocking))add('DESIGN_CONTROLS_REQUIRED','design');
 if(!Number.isInteger(design.maxRuns)||design.maxRuns<1||design.maxRuns>200||totalRuns>design.maxRuns||design.maxDurationHours!==null&&(!Number.isFinite(design.maxDurationHours)||design.maxDurationHours<=0||design.maxDurationHours>10000))add('RESOURCE_LIMIT_INVALID','design.maxRuns');
 if(strategy==='adaptive'){
  const rule=design.adaptiveRule;
  if(!rule||!value(rule.trigger)||!value(rule.nextBatchRule)||!Number.isInteger(rule.maxAdditionalRuns)||rule.maxAdditionalRuns<1||rule.maxAdditionalRuns>100||totalRuns+rule.maxAdditionalRuns>design.maxRuns)add('ADAPTIVE_RULE_REQUIRED','design.adaptiveRule');
 }else if(design.adaptiveRule!=null)add('UNEXPECTED_ADAPTIVE_RULE','design.adaptiveRule');
 if(!Array.isArray(metrics)||!metrics.length||metrics.length>6||metrics.some(m=>!m||!value(m.name,160)||!['conversion','analytical-yield','isolated-yield','selectivity','rate','other'].includes(m.basis)||!value(m.unit,80)||!value(m.method)||!value(m.calibration)||!['maximize','minimize','target','discriminate'].includes(m.goal)||typeof m.target!=='string'||m.target.length>240||m.goal==='target'&&!value(m.target,240)))add('METRIC_DEFINITION_REQUIRED','metrics');
 if(researchMode==='reaction-optimization'&&!metrics?.some?.(m=>m&&['maximize','minimize','target'].includes(m.goal)))add('OPTIMIZATION_OBJECTIVE_REQUIRED','metrics');
 if(minimumHypothesesForResearchMode(researchMode)===2&&(!Array.isArray(hypothesisIds)||hypothesisIds.length<2))add('COMPETING_HYPOTHESES_REQUIRED','hypothesisIds');
 if(!Array.isArray(hypothesisIds)||!hypothesisIds.length||hypothesisIds.length>4||new Set(hypothesisIds).size!==hypothesisIds.length||hypothesisIds.some(id=>!value(id,240)))add('HYPOTHESIS_BINDING_REQUIRED','hypothesisIds');
 if(!Array.isArray(decisionCriteria)||decisionCriteria.length>8||decisionCriteria.some(c=>!c||!hypothesisBindings.includes(c.hypothesisId)||!value(c.observation)||!value(c.reason)||!['supports','challenges','inconclusive'].includes(c.interpretation))||hypothesisBindings.some(id=>!decisionCriteria?.some?.(c=>c?.hypothesisId===id)))add('DECISION_CRITERIA_REQUIRED','decisionCriteria');
 if(!list(controls)||!list(stopConditions)||!list(safetyBoundaries))add('CONTROL_OR_STOP_BOUNDARY_REQUIRED','controls');
 if(!Array.isArray(prerequisites)||prerequisites.length)add('UNRESOLVED_PREREQUISITES','prerequisites');
 return {version:RESEARCH_DESIGN_VERSION,status:findings.length?'incomplete':'passed',totalRuns,findings,authority:'structure-and-resource-checks-only; not scientific validation'};
}
