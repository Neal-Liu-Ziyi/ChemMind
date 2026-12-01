const factor={type:'object',properties:{name:{type:'string',minLength:1,maxLength:80},type:{type:'string',enum:['categorical','numeric']}},required:['name','type'],additionalProperties:false};
const values={type:'object',additionalProperties:{type:['string','number','boolean']}};
const candidate={type:'object',properties:{id:{type:'string',minLength:1,maxLength:128},values},required:['id','values'],additionalProperties:false};
const observation={...candidate,properties:{...candidate.properties,value:{type:'number',minimum:0,maximum:100}},required:['id','values','value']};
const common={factors:{type:'array',minItems:1,maxItems:16,items:factor},observations:{type:'array',minItems:2,maxItems:256,items:observation},noise:{type:'number',exclusiveMinimum:0,maximum:1},lengthScale:{type:'number',exclusiveMinimum:0,maximum:1000},exploration:{type:'number',minimum:0,maximum:100},language:{type:'string',enum:['en','zh']},includeArtifacts:{type:'boolean'}};
export const optimizationTools=[
 {name:'optimization_recommend',description:'Select unmeasured conditions using a fixed-RBF Gaussian process and expected improvement. Observations contain measured yield percentages; candidates must contain only condition features. Excludes measured combinations, returns predictive mean, model standard deviation and EI; batch selection uses mean fantasies. Requires local Python with NumPy/SciPy.',inputSchema:{type:'object',properties:{...common,candidates:{type:'array',maxItems:1024,items:candidate},batchSize:{type:'integer',minimum:1,maximum:8}},required:['factors','observations','candidates'],additionalProperties:false}},
 {name:'optimization_replay',description:'Replay archived measured conditions with sequentially revealed yields. Compare GP–EI, random and ascending/descending input order using common NumPy random initializations. This is retrospective simulation, not new chemistry experiments. Supply rows in the intended well order. Requires local Python with NumPy/SciPy.',inputSchema:{type:'object',properties:{...common,observations:{...common.observations,maxItems:64},initialSize:{type:'integer',minimum:1,maximum:64},repeats:{type:'integer',minimum:1,maximum:100},seed:{type:'integer',minimum:0,maximum:4294957196},budget:{type:'integer',minimum:1,maximum:64}},required:['factors','observations'],additionalProperties:false}},
];
const csvCell=value=>`"${String(value??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')}"`;
export async function callOptimization(name,args){
 const {runBayesianOptimization}=await import('../dist/modeling/bayesian-optimization.mjs');
 const {language,includeArtifacts,...input}=args;
 const result=await runBayesianOptimization({...input,mode:name==='optimization_replay'?'replay':'recommend'});
 const files=[{name:'bayesian-optimization.json',mediaType:'application/json',text:JSON.stringify(result,null,2)}];
 const rows=result.replay?.traces||result.recommendations;
 const fields=result.replay?['seed','method','query','id','value','best','phase']:['rank','id','values','predictedMean','predictedStd','expectedImprovement'];
 files.push({name:result.replay?'replay-traces.csv':'recommended-conditions.csv',mediaType:'text/csv',text:'\ufeff'+[fields.join(','),...rows.map(row=>fields.map(f=>csvCell(typeof row[f]==='object'?JSON.stringify(row[f]):row[f])).join(','))].join('\r\n')});
 return {result,files};
}
