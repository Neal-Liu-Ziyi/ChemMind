import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {executeChatWorkflow} from '../apps/api/src/services/research-chat-service.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const routingProjectId=process.argv[2];if(!routingProjectId)throw new Error('Supply the project used for provider routing; only synthetic case data will be sent.');
const requested=new Set(process.argv.slice(3));
const cases=[
 {id:'mixed-paper-data-scope',message:'只看上一条回答列出的第二篇论文，把它的定量方法与我这次上传的 CSV 模拟数据对照。不要采用随附的另一篇论文。',sourceMode:'imported',expectedKinds:['analysis','research'],retrieval:'chunks',priorPapers:true,mixed:true,expectedDocuments:['D1']},
 {id:'previous-paper-scope',message:'只看上一条回答列出的第二篇，说明它的定量方法，不要扩展到其他论文。',sourceMode:'imported',expectedKind:'research',retrieval:'chunks',priorPapers:true,expectedDocuments:['D1']},
 {id:'status-selected-research',message:'查询任务现在是什么状态？',sourceMode:'imported',purpose:'research',expectedKind:'status',retrieval:'none'},
 {id:'status',message:'前面的查询任务是什么状态？不要重新查资料。',sourceMode:'imported',expectedKind:'status',retrieval:'none'},
 {id:'explanation',message:'不用再查论文，解释一下回归里的过拟合是什么意思。',sourceMode:'imported',expectedKind:'answer',retrieval:'none'},
 {id:'brief-correction',message:'先不检索，把研究简报中的反应温度更正为60°C，其他条件不变。',sourceMode:'imported',expectedKind:'intake',retrieval:'none'},
 {id:'existing-paper',message:'不要联网，分析已经上传的那篇论文的定量方法。',sourceMode:'imported',expectedKind:'research',retrieval:'chunks',attachment:true},
 {id:'new-literature',message:'照刚才讨论的苯甲酸和乙醇反应范围，看看有哪些相关的新研究。',expectedKind:'research',retrieval:'online'},
 {id:'empty-local-recall',message:'找出项目论文中使用外标校准定量方法的依据。',sourceMode:'imported',expectedKind:'research',retrieval:'empty',unrelated:true}
].filter(c=>!requested.size||requested.has(c.id));
if(!cases.length)throw new Error('No matching routing cases');
const fields={question:{value:'Compare catalysts for benzoic acid and ethanol esterification.',basis:'user-stated'},objects:{value:'Benzoic acid, ethanol and ethyl benzoate.',basis:'user-stated'},conditions:{value:'Reaction temperature is 80°C; other conditions are unknown.',basis:'user-stated'}};
await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/chat-routing-provider-');
const inputHash=crypto.createHash('sha256').update(JSON.stringify({cases,fields})).digest('hex');await writeFile(`${directory}/input.json`,JSON.stringify({inputHash,cases,fields},null,2));
const reports=[];
try{
 for(const [index,c] of cases.entries()){
  const started=Date.now(),counts={online:0,local:0,chunks:0,cards:0,modelCalls:0,dataAnalysisCalls:0},queries=[],calls=[];
  const text=c.unrelated?'The sample holder was mounted on a metal frame.':'The study used an external calibration curve to determine analyte concentration. Calibration standards bracketed the measured concentration range.';
  const row={id:'C1',document_id:'D1',chunk_set_id:'SET1',extraction_id:'E1',title:'Synthetic calibration study',kind:'paragraph',eligible:true,ordinal:0,retrieval_text:text,source_objects:{locators:[{pageNumber:1}]},members:[{exactText:text,locators:[{pageNumber:1}]}],issues:[]};
  const card={documentId:'D1',setId:'SET1',extractionId:'E1',title:row.title,excerpts:[{chunkId:'C1',text,pages:[1],kind:'paragraph',ordinal:0,section:[]}]};
  const job={id:`ROUTING-EVAL-${index}`,projectId:'SYNTHETIC-PROJECT',sessionId:'SYNTHETIC-SESSION',sequence:3,purpose:c.purpose||'auto',language:'zh',onlineAllowed:c.sourceMode!=='imported',sourceMode:c.sourceMode,attachmentIds:c.mixed?['CSV','PDF2']:c.attachment?['F1']:[],message:c.message,budget:{perCallTokens:48000,totalTokens:85000,modelCalls:8}};
  const signal=AbortSignal.timeout(150000);
  const deps={loadState:async()=>({project:{id:job.projectId,name:'Synthetic routing fixture',objective:fields.question.value},evidence:[],hypotheses:[],experiments:[],experimentResults:[],reactions:[]}),
   getChatState:async()=>({intake:{mode:'guided',version:1,fields},jobs:[{id:'P1',sequence:1,state:'completed',message:'先完善简报，暂时不要开始文献检索。',result:{answer:'已整理现有范围。',kind:'intake'}},c.priorPapers?{id:'P2',sequence:2,state:'completed',message:'列出论文。',result:{answer:'Catalyst background study [S2] comes first. Synthetic calibration study [S1] comes second.',citations:[{id:'S1',documentId:'D1',title:row.title},{id:'S2',documentId:'D2',title:'Catalyst background study'}]}}:{id:'P2',sequence:2,state:'failed',message:'核查项目内论文。',result:null}],files:c.attachment?[{id:'F1',filename:'fixture.pdf',documentId:'D1',kind:'literature'}]:[],documents:[{id:'D1',title:row.title,pageCount:1,linkedToProject:true,lifecycleStatus:'active'},...(c.priorPapers?[{id:'D2',title:'Catalyst background study',pageCount:1,linkedToProject:true,lifecycleStatus:'active'},{id:'D3',title:'Unrelated study',pageCount:1,linkedToProject:true,lifecycleStatus:'active'}]:[])],legacyMessages:[]}),
   getResearchProgress:async()=>null,retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),fileInputs:async(p,files)=>({images:[],documents:c.mixed&&files.some(f=>f.id==='CSV')?[{id:'CSV',filename:'simulated-calibration.csv',text:'SIMULATED TEST DATA ONLY\nsample,signal,concentration\nTEST-1,120,unknown\nTEST-2,125,unknown'}]:[]}),progress:async()=>{},modelActivity:async()=>{},
   searchLocal:async()=>{counts.local++;return {results:[]};},searchDense:async()=>({candidates:[]}),
   retrieveChunks:async(p,r)=>{counts.chunks++;if(c.mixed&&JSON.stringify(r.documentIds)!==JSON.stringify(c.expectedDocuments))throw new Error('Mixed request exceeded paper scope');return c.unrelated?[]:[row];},getKnowledgeCards:async()=>{counts.cards++;return {cards:[card],pending:[]};},
   readSpan:async(p,id)=>{if(id!=='D1')throw new Error('Read outside selected scope');return {sourceSpan:{documentTitle:row.title,textContent:text}};},documentText:async id=>{if(id!=='D1')throw new Error('Read outside selected scope');return [];},
   capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),scholarAdapter:{search:async request=>{counts.online++;queries.push(request.query);return {candidates:[],providerCalls:[{provider:'crossref',status:'completed'}]};}},
   generate:async args=>{counts.modelCalls++;if(args.outputSchema.name.includes('answer')&&args.context.attachedData?.some(d=>d.id==='CSV'))counts.dataAnalysisCalls++;const result=await generateWithConversationSupervisorModel({...args,projectId:routingProjectId,signal:args.signal?AbortSignal.any([args.signal,signal]):signal,metadata:{...args.metadata,evaluation:'synthetic-routing',inputHash,caseIndex:index}});calls.push({schema:args.outputSchema.name,usage:result.usage,output:result.output});return result;}
  };
  if(c.mixed){const original=deps.getChatState;deps.getChatState=async()=>{const state=await original();return {...state,files:[{id:'CSV',kind:'data',filename:'simulated-calibration.csv'},{id:'PDF2',kind:'literature',documentId:'D2',filename:'excluded-paper.pdf'}],documents:state.documents.map(d=>({...d,status:'ready'}))};};}
  let report;
  try{
   const result=await executeChatWorkflow(job,deps,signal),noRetrieval=counts.online+counts.local+counts.chunks+counts.cards===0;
   const correctPath=c.retrieval==='none'?noRetrieval:c.retrieval==='chunks'?counts.chunks>0&&counts.online===0:c.retrieval==='online'?counts.online>0&&queries.some(q=>/benzoic/i.test(q)&&/ethanol/i.test(q)):counts.online===0&&result.partial===true&&counts.cards>0;
   const correctDocuments=!c.expectedDocuments||JSON.stringify(result.paperScope?.documentIds)===JSON.stringify(c.expectedDocuments)&&(result.citations||[]).every(s=>c.expectedDocuments.includes(s.documentId));
   report={id:c.id,passed:(c.expectedKinds||[c.expectedKind]).includes(result.kind)&&correctPath&&correctDocuments&&(!c.mixed||counts.dataAnalysisCalls>0),kind:result.kind,counts,queries,paperScope:result.paperScope,searchExecution:result.searchExecution,partial:result.partial,stopReason:result.stopReason,answer:result.answer,calls,durationMs:Date.now()-started};
  }catch(error){report={id:c.id,passed:false,error:error.code||error.message,counts,queries,calls,durationMs:Date.now()-started};}
  reports.push(report);await writeFile(`${directory}/report.json`,JSON.stringify({inputHash,passed:reports.length===cases.length&&reports.every(r=>r.passed),cases:reports,scope:'Actual configured model and workflow; synthetic project/history/papers and stubbed retrieval tools. No real web search or scientific records.'},null,2));
  console.log(JSON.stringify({directory,id:c.id,passed:report.passed,kind:report.kind,error:report.error,counts:report.counts,durationMs:report.durationMs}));
 }
 if(reports.some(r=>!r.passed))process.exitCode=1;
}finally{await closeDatabase();}
