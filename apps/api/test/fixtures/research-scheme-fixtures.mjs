import {CONDITION_FIELDS} from '../../src/services/research-scheme-policy.mjs';

export const contract={goal:'研究酸与醇的酯化探索',fixedComponents:['ethanol'],variableComponent:'carboxylic acid',transformation:'esterification',componentCount:2,categories:[{id:'acids',name:'羧酸',english:'carboxylic acids'}],constraints:['温度不超过 80 °C'],excludedElements:[],sourceScope:'project',documentIds:null};
export const source={id:'S1',key:'fixture:1',title:'Fixture methods (synthetic test data)',kind:'full-text',text:'The mixture was heated at 60 °C for 2 h in ethanol. Acetic acid and ethanol were evaluated under these conditions.',url:'https://example.org/methods'};
export const candidate={id:'M1',name:'乙酸',canonicalSmiles:'CC(=O)O',categoryId:'acids',categoryIds:['acids'],rationale:'用于单元测试的待验证候选',uncertainty:['未在本反应体系验证'],evidence:[{source:{...source,text:undefined},quote:source.text,relation:'analogous'}],verification:{structure:'parsed',experiment:'not-tested'},disposition:'candidate',scaffold:{key:'acyclic-acid'}};
export const request={action:'start',mode:'full',screeningCount:7,selectedIds:[],focus:'形成研究方案',hypothesisRef:'',branchAction:'none',userContext:['温度固定为 25 °C'],language:'zh'};
export const hypothesisDraft={previousRef:'',statement:'在该模型反应中，酸催化可能影响酯化速率',conditions:['仅限当前醇与酸体系'],candidateRefs:['C1'],prediction:'改变催化剂后初期反应速率发生可检测变化',alternative:'观察差异可能来自水含量',discriminatingObservation:'在相同水含量下比较初期速率',evidence:[{sourceId:'S1',quote:source.text,relation:'context',interpretation:'方法条件的类比'}],decision:'seek-evidence',reason:'当前引用未直接证明速率机制',boundary:'不能推广至所有羧酸或解释为已成功反应'};
export const reasoningOutput={summary:'先检查催化与水含量两种解释，所有建议均待验证。',hypotheses:[hypothesisDraft],lessons:[{candidateRefs:['C1'],fact:'资料中有酸与醇的条件描述',interpretation:'应进一步检索水含量控制',boundary:'仅限当前模型体系，不是整类适用性',nextAction:'查找 water content esterification kinetics control',decision:'seek-evidence',evidence:hypothesisDraft.evidence}],gaps:['没有本项目的实测结果']};
export const frameOutput={modelReactions:[{candidateRef:'C1',selectionReason:'简单结构用于分辨条件效应'}],products:[{candidateRef:'C1',title:'乙酸乙酯候选',reactants:[{name:'乙酸',smiles:'CC(=O)O'},{name:'乙醇',smiles:'CCO'}],product:{name:'乙酸乙酯',smiles:'CCOC(C)=O'},rationale:'用于测试的产物假设',reactionSites:['羧基碳与醇氧'],competingPathway:'其他脱水路径待排查',uncertainties:['未验证反应'],evidence:hypothesisDraft.evidence}],controls:[{candidateRef:'C1',hypothesisRefs:['H1'],purpose:'区分催化与含水量效应',change:'固定含水量，改变催化剂',expectedObservation:'初期速率改变',alternativeObservation:'速率未改变',interpretation:'前者支持催化贡献，后者仍需排除灵敏度不足',limitations:['单次对照不证明机理'],evidence:[]}],gaps:[]};
export function screeningRow(index=0){return {candidateRef:'C1',hypothesisRefs:['H1'],purpose:`测试第 ${index+1} 组`,difference:`改变提议的浓度水平 ${index+1}`,parameters:CONDITION_FIELDS.map(([field])=>({field,value:field==='temperature'?'60':field==='concentration'?`${index+1}`:'',unit:field==='temperature'?'°C':field==='concentration'?'mol/L':'',basis:field==='temperature'?'reported':field==='concentration'?'transfer-proposal':'unknown',sourceId:'S1',quote:source.text,rationale:field==='concentration'?'测试夹具中的梯度提议，未实验验证':''})),constraints:[{constraint:contract.constraints[0],status:'satisfied',reason:'60 °C 不超过边界；仍需审阅'}],prerequisites:[]};}
export function harness(){
 const task={id:'SCHEME-TEST',projectId:'P',explorationId:'R',version:1,parentId:null,leaseToken:'lease',checkpoint:{},request:structuredClone(request)};
 const input={contract:structuredClone(contract),explorationVersion:1,candidates:[structuredClone(candidate)],previous:[],lessons:[],previousDesign:null,coverage:[],allCandidates:[structuredClone(candidate)]};
 const state={calls:0,reads:0,stages:[],result:null};
 const repository={loadSchemeInput:async()=>structuredClone(input),saveSchemeProgress:async(t,data)=>{task.checkpoint=structuredClone(data.checkpoint);state.stages.push(data.stage);},reserveSchemeCall:async()=>true,finishSchemeCall:async(t,checkpoint)=>{task.checkpoint=structuredClone(checkpoint);},completeResearchScheme:async(t,result,checkpoint)=>{state.result=result;task.checkpoint=structuredClone(checkpoint);}};
 const generate=async({outputSchema,metadata})=>{
  state.calls++;let output;
  if(outputSchema.name.includes('queries'))output={queries:['acid water content esterification kinetics'],purpose:'test'};
  else if(outputSchema.name.includes('hypotheses'))output=structuredClone(reasoningOutput);
  else if(outputSchema.name.includes('frame'))output=structuredClone(frameOutput);
  else {const offset=Number(metadata.stage.split('-')[1]);output={rows:Array.from({length:Math.min(3,task.request.screeningCount-offset)},(_,i)=>screeningRow(offset+i))};}
  return {output,usage:{input_tokens:100,output_tokens:100},model:'fixture'};
 };
 return {task,input,state,repository,generate,deps:{repository,generate,verifySources:async()=>{},markEvidence:async()=>{},retrieveSources:async()=>{state.reads++;return {sources:[structuredClone(source)],errors:[],execution:{local:'completed',online:'not-requested'}};}}};
}
