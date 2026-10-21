export const source={id:'S1',key:'page:DOC:1',documentId:'DOC',title:'Synthetic test evidence',kind:'full-text',pageNumber:1,text:'A nucleophile trapped the intermediate in this model reaction.'};
export const branch={title:'检验第三组分捕获路径',previousRef:'',kind:'multicomponent',hypothesis:'第三组分可能捕获中间体，形成不同于两组分路线的产物。',whyNow:'新增文献提供了捕获中间体的线索。',benefit:'检验是否可拓展产物类型。',thirdComponentRole:'亲核捕获伙伴',productContribution:'第三组分的结构片段预计进入产物，尚待验证。',assumptions:['中间体可被捕获'],risks:['竞争副反应'],constraintFit:'compatible',constraintReason:'保留固定组分和温度边界。',scopeChange:true,recommendation:'recommend',comparison:'与继续优化两组分路线比较，先判断新产物路径是否存在。',verification:'在相同条件下比较加入与不加入捕获伙伴的产物。',alternativeOutcome:'未观察到差异则需检查检测限和竞争路径。',evidence:[{sourceId:'S1',quote:source.text,relation:'supporting'}]};
export const output={summary:'可以检验新的捕获路径，不能视为成功反应。',baseline:'继续原两组分路线',baselineReason:'已有项目积累',branches:[branch],gaps:[]};
export function harness(){
 const snapshot={active:true,ready:true,hash:'snapshot',input:{project:{id:'P'},goal:'检验原反应',brief:{},constraints:[],projectConstraints:{constraints:['保持固定组分']},formalBrief:null,contract:null,results:[],hypotheses:[],scheme:null,research:[],documentIds:['DOC'],language:'zh'}};
 const task={projectId:'P',id:'DIR',revision:1,leaseToken:'lease',checkpoint:{}};
 const state={calls:[],reservations:0,finished:[],reads:0};
 const repository={loadDirectionSnapshot:async()=>structuredClone(snapshot),openDirectionRun:async()=>structuredClone(task),previousDirections:async()=>[],saveDirectionCheckpoint:async(t,cp,{reserve=false}={})=>{task.checkpoint=structuredClone(cp);if(reserve)state.reservations++;},finishDirectionReview:async(t,s,result,error)=>{state.finished.push({result,error});return true;}};
 const generate=async args=>{state.calls.push(args);return {output:structuredClone(args.outputSchema.name.includes('queries')?{queries:['intermediate trapping nucleophile'],reason:'test'}:output),model:'fixture',usage:{input_tokens:10,output_tokens:10}};};
 const retrieve=async(t,q)=>{state.reads++;state.scope=t.run.contract;return {sources:[structuredClone(source)],errors:[],execution:{local:'completed',online:'not-requested'}};};
 return {snapshot,task,state,repository,generate,retrieve,deps:{repository,generate,retrieve,verifySources:async()=>{},throwErrors:true}};
}
