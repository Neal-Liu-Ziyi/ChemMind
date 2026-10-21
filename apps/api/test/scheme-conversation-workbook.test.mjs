import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {schemeConversationContext,prepareConversationSchemeInput,isWorkbookDownload} from '../src/services/scheme-conversation-context.mjs';
import {handleSchemeRequest,executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {schemeWorkbookData,researchSchemeWorkbook} from '../src/services/research-scheme-workbook.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {documentParserSettings} from '../src/services/document-parser-settings.mjs';
import {request,harness} from './fixtures/research-scheme-fixtures.mjs';

const original='请根据推荐的反应底物 列出实验方案 包括 条件 底物 和产物 写成excel表格的形式';
const followup='磺酰叠氮 烯烃 和羧酸';
const job={id:'J2',projectId:'P',sequence:2,sessionId:'S',message:followup,attachmentIds:[],purpose:'auto',onlineAllowed:false,language:'zh'};
const prior=[{id:'J1',sequence:1,state:'completed',message:original,result:{scopeClarification:true,answer:'需要先明确底物探索范围。'}}];
const raw={goal:'三组分反应的代表性底物初筛',components:['磺酰叠氮','烯烃','羧酸'],transformation:'待验证的三组分转化',constraints:['温度不超过 80 °C'],excludedElements:[],
 representatives:[{title:'三组分模型',reactants:[{name:'甲磺酰叠氮（示例）',smiles:'CS(=O)(=O)N=[N+]=[N-]'},{name:'苯乙烯（示例）',smiles:'C=Cc1ccccc1'},{name:'乙酸（示例）',smiles:'CC(=O)O'}],selectionReason:'测试用代表性组合，未确认可反应',basis:'proposed-example'}],missingEssentials:[]};
const draft={...request,intentQuote:followup,candidateRefs:[],missingEssentials:[],inputSource:'conversation',outputFormat:'report',tableColumns:[]};
function deps(extra={}){return {loadState:async()=>({project:{name:'Test'},reactions:[],hypotheses:[],experimentResults:[]}),getChatState:async()=>({jobs:prior,files:[],documents:[],legacyMessages:[],intake:{version:1,mode:'paused',fields:{}}}),fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},substrateContext:async()=>null,...extra};}

test('pending Excel intent survives terse component replies; unrelated completed turns break the chain',()=>{
 const context=schemeConversationContext(prior);assert.equal(context.pendingRequest.message,original);assert.equal(context.pendingRequest.outputFormat,'xlsx');
 const repeated=[...prior,{...job,result:{scopeClarification:true},state:'completed'}];
 assert.deepEqual(schemeConversationContext(repeated).pendingRequest.supplements,[followup]);
 assert.equal(schemeConversationContext([...prior,{sequence:2,message:'服务器地址是什么',result:{answer:'地址'},state:'completed'}]).pendingRequest,null);
 assert.equal(isWorkbookDownload('下载 Excel'),true);assert.equal(isWorkbookDownload('不要导出 Excel'),false);assert.equal(isWorkbookDownload('修改温度后导出 Excel'),false);
 assert.equal(isWorkbookDownload('设计一份方案并导出 Excel'),false);
});

test('the reported follow-up reaches a conversation-based scheme without requiring exploration commands',async()=>{
 let classified=false,seeded=false,created=false;
 const result=await executeChatWorkflow(job,deps({generate:async({context,outputSchema})=>{
  if(outputSchema.name==='research_chat_plan_v2'){
   assert.equal(context.schemeConversation.pendingRequest.message,original);assert.equal(context.researcherMessage,followup);
   assert.match(context.researchSchemeInstructions,/exploration is NOT a prerequisite/);classified=true;
   return {output:{intent:'research',intentQuote:followup,retrievalScope:'project',researchScheme:draft,paperScope:{mode:'all',documentIds:[],excludeDocumentIds:[],scopeQuote:''}}};
  }
  assert.equal(outputSchema.name,'research_scheme_conversation_input_v1');assert.equal(context.schemeConversation.pendingRequest.outputFormat,'xlsx');seeded=true;return {output:raw};
 },handleSchemeRequest:(j,r,options)=>handleSchemeRequest(j,r,{...options,repository:{createResearchScheme:async(projectId,body)=>{
  assert.equal(projectId,'P');assert.equal(body.explorationId,undefined);assert.equal(body.request.outputFormat,'xlsx');
  assert.equal(body.conversationInput.conversationReactions[0].reactants.length,3);assert.equal(body.conversationInput.contract.sourceScope,'project');
  assert.deepEqual(body.conversationInput.contract.documentIds,[]);created=true;return {id:'SC'};
 }}})}));
 assert.ok(classified&&seeded&&created);assert.equal(result.researchSchemeId,'SC');assert.match(result.answer,/Excel/);
});

test('direct request can reuse prior recommendations and a specific clarification retains the original deliverable',async()=>{
 const context=schemeConversationContext(prior);
 const first=await handleSchemeRequest({...job,id:'J1',message:original},{...draft,intentQuote:original},{conversationContext:schemeConversationContext([]),resolveConversationInput:async()=>({missingEssentials:['请补充反应组分名称']})});
 assert.equal(first.pendingSchemeRequest.message,original);assert.equal(first.pendingSchemeRequest.outputFormat,'xlsx');
 const next=await handleSchemeRequest(job,draft,{conversationContext:schemeConversationContext([{...prior[0],result:first}]),resolveConversationInput:async()=>prepareConversationSchemeInput(raw,{job,context}),repository:{createResearchScheme:async(p,b)=>{assert.equal(b.request.outputFormat,'xlsx');return {id:'DONE'};}}});
 assert.equal(next.researchSchemeId,'DONE');
 const input=await prepareConversationSchemeInput(raw,{job,context});
 const recommendation={jobId:'J0',candidates:[{reactants:input.conversationReactions[0].reactants}]};
 const reused=await prepareConversationSchemeInput(raw,{job,context:{recommendedReactions:recommendation}});
 assert.equal(reused.conversationReactions[0].basis,'previous-recommendation');
 assert.deepEqual(reused.candidates[0].evidence,[],'Previous recommendations never turn into citations');
 const invalid=await prepareConversationSchemeInput({...raw,representatives:[{...raw.representatives[0],reactants:[{name:'unknown',smiles:'bad'}]}]},{job,context});
 assert.match(invalid.missingEssentials[0],/具体名称或 SMILES/);
});

test('download is read-only with zero model calls; unrelated questions do not resume a pending plan',async()=>{
 const saved={id:'SC',version:1,result:{},request};
 const exported=await executeChatWorkflow({...job,message:'下载 Excel'},deps({researchSchemeContext:async()=>saved,generate:async()=>assert.fail('No model call for download'),handleSchemeRequest:(j,r,options)=>handleSchemeRequest(j,r,{...options,repository:{getResearchScheme:async()=>saved,createResearchScheme:async()=>assert.fail('No new task')}})}));
 assert.equal(exported.researchSchemeId,'SC');assert.match(exported.answer,/不会重新研究/);
 const direct=await executeChatWorkflow({...job,message:'为什么这个名字这样写'},deps({generate:async()=>({output:{intent:'answer',intentQuote:'为什么这个名字这样写',retrievalScope:'none',answer:'名称解释',queries:[],researchScheme:null}}),handleSchemeRequest:async()=>assert.fail('Unrelated turn')}));
 assert.equal(direct.researchSchemeId,undefined);
});

test('clarification carries a restricted paper scope across a short reply',async()=>{
 const documents=[{id:'D1',title:'Selected paper'},{id:'D2',title:'Other paper'}];
 const firstMessage='只根据第一篇文献整理 Excel 实验方案';
 const firstJob={...job,id:'SCOPE1',sequence:1,message:firstMessage};
 const baseDeps=deps({getChatState:async()=>({jobs:[],files:[],documents,legacyMessages:[],intake:{version:1,mode:'paused',fields:{}}})});
 const first=await executeChatWorkflow(firstJob,{...baseDeps,generate:async({outputSchema})=>({output:outputSchema.name==='research_chat_plan_v2'?{intent:'research',intentQuote:firstMessage,retrievalScope:'project',researchScheme:{...draft,intentQuote:firstMessage},paperScope:{mode:'selected',documentIds:['P1'],excludeDocumentIds:[],scopeQuote:'只根据第一篇文献'}}:{...raw,components:[],representatives:[],missingEssentials:['请补充反应组分']}})});
 assert.deepEqual(first.pendingSchemeRequest.sourceScope.paperScope.documentIds,['D1']);
 const second=await executeChatWorkflow({...job,id:'SCOPE2'},deps({getChatState:async()=>({jobs:[{...firstJob,state:'completed',result:first}],files:[],documents,legacyMessages:[],intake:{version:1,mode:'paused',fields:{}}}),
  generate:async({outputSchema})=>({output:outputSchema.name==='research_chat_plan_v2'?{intent:'research',intentQuote:followup,retrievalScope:'project',researchScheme:draft,paperScope:{mode:'all',documentIds:[],excludeDocumentIds:[],scopeQuote:''}}:raw}),
  handleSchemeRequest:(j,r,options)=>handleSchemeRequest(j,r,{...options,repository:{createResearchScheme:async(p,b)=>{assert.deepEqual(b.conversationInput.contract.documentIds,['D1']);return {id:'SCOPED'};}}})}));
 assert.equal(second.researchSchemeId,'SCOPED');
});

test('dynamic workbook adapts to arity and conditions, exports literal text and typed values with provenance',async()=>{
 const h=harness(),result=await executeResearchScheme(h.task,h.deps),run={...h.task,result,status:'completed',scopeCurrent:true};
 const basic=await schemeWorkbookData(run);
 assert.ok(basic.columns.some(c=>c.title==='底物 2'));assert.ok(!basic.columns.some(c=>c.title==='底物 3'));
 assert.ok(!basic.columns.some(c=>c.title==='配体'),'Unspecified optional legacy fields are omitted');
 const row=result.screenings[0];row.purpose='=HYPERLINK("https://example.org","formula must not run")';
 row.parameters.temperature.evidence.source.available=false;
 row.parameters['光源波长']={value:'450',unit:'nm',basis:'transfer-proposal',rationale:'测试建议，未验证'};
 run.request.tableColumns=['CAS','精确质量'];
 const changed=await schemeWorkbookData(run),headers=changed.columns.map(c=>c.title);
 assert.ok(headers.includes('光源波长 (nm)'));assert.equal(changed.rows[0].values[headers.indexOf('温度 (°C)')],'待确认');
 const concentrationIndex=changed.columns.findIndex(c=>c.field==='concentration');assert.equal(typeof changed.rows[0].values[concentrationIndex],'number');
 assert.equal(changed.rows[0].values[headers.indexOf('底物 1 CAS（待核对）')],'待核对');
 assert.ok(Math.abs(changed.rows[0].values[headers.indexOf('产物 1 精确质量 (Da)')]-88.05243)<0.0001);
 const bytes=await researchSchemeWorkbook(run);assert.equal(bytes.subarray(0,2).toString(),'PK');
 const inspect=promisify(execFile)(documentParserSettings().python,['-I','-B','-c',"import sys,io,json;from openpyxl import load_workbook;w=load_workbook(io.BytesIO(sys.stdin.buffer.read()),data_only=False);s=w.worksheets[0];print(json.dumps({'sheets':w.sheetnames,'headers':[c.value for c in s[1]],'purpose':s['B2'].value,'type':s['B2'].data_type,'formulas':sum(c.data_type=='f' for ws in w for row in ws for c in row)},ensure_ascii=False))"],{encoding:'utf8'});
 inspect.child.stdin.end(bytes);const parsed=JSON.parse((await inspect).stdout);
 assert.equal(parsed.type,'s');assert.equal(parsed.formulas,0);assert.match(parsed.purpose,/HYPERLINK/);assert.deepEqual(parsed.sheets,['实验方案','依据与待确认','机理对照']);
 if(process.env.SCHEME_WORKBOOK_PREVIEW_PATH)await writeFile(process.env.SCHEME_WORKBOOK_PREVIEW_PATH,bytes);
 result.conversationReactions=[{candidateId:row.candidateId,reactants:[{name:'A',smiles:'CCO'},{name:'B',smiles:'CC(=O)O'},{name:'C',smiles:'O'}],uncertainty:'示例'}];
 assert.ok((await schemeWorkbookData(run)).columns.some(c=>c.title==='底物 3'));
 await assert.rejects(researchSchemeWorkbook({...run,result:{}}),/还没有可导出/);
});
