// Isolated deterministic worker for process-restart tests; never contacts a model provider.
import {closeDatabase} from '../../apps/api/src/repositories/database.mjs';
import * as store from '../../apps/api/src/repositories/research-chat-repository.mjs';
import {executeChatWorkflow} from '../../apps/api/src/services/research-chat-service.mjs';
import {retrieveHybridChunks} from '../../apps/api/src/services/hybrid-chunk-service.mjs';
if(process.env.AUTO_R_PAPER_LIFECYCLE_WORKER==='1'){
let input='';for await(const part of process.stdin)input+=part;
const {mode}=JSON.parse(input),controller=new AbortController(),calls=[];
try{
 const job=await store.claimChatJob();if(!job)throw new Error('No test job');
 const cards=Array.from({length:6},(_,i)=>({documentId:`D${i}`,setId:`SET${i}`,title:`Study ${i}`,excerpts:[{chunkId:`C${i}`,pages:[2],section:[],text:'Catalyst deactivation was measured.'}]}));
 try{
  const rows=cards.map(c=>({id:c.excerpts[0].chunkId,document_id:c.documentId,chunk_set_id:c.setId,eligible:true,kind:'paragraph',title:c.title,rank:1,retrieval_text:c.excerpts[0].text,source_objects:{locators:[{pageNumber:2}]}}));
  const result=await executeChatWorkflow(job,{getKnowledgeCards:async()=>({cards,pending:[]}),hybridCurrentRows:async()=>rows,retrieveHybridChunks:(p,r)=>retrieveHybridChunks(p,r,{currentRows:async()=>rows,keyword:async()=>({rows}),dense:async()=>({rows:[]})}),readCardAssessments:async()=>[],saveCardAssessment:async()=>{},generate:async request=>{
   calls.push(request.outputSchema.name);
   if(request.outputSchema.name.includes('routing'))return {output:{kind:'topic',terms:['deactivation'],entities:[]},usage:{input_tokens:10,output_tokens:10}};
   if(calls.length===3&&mode!=='resume'){
    if(mode==='cancel'){await store.controlChatJob(job.projectId,job.id,'cancel');controller.abort(new Error('Cancelled by fixture researcher'));throw controller.signal.reason;}
    throw Object.assign(new Error('Worker terminated after checkpoint'),{code:'TEST_WORKER_STOP'});
   }
   return {output:{matches:request.context.sources.map(s=>({sourceId:s.id,status:'confirmed',quote:s.text,explanation:'Reported deactivation.'}))},usage:{input_tokens:10,output_tokens:10}};
  }},controller.signal);
  await store.finishChatJob(job,result);console.log(JSON.stringify({id:job.id,calls,state:'completed',citations:result.citations.length,inspected:result.statistics.inspectedPapers}));
 }catch(error){await store.finishChatJob(job,null,error.message);console.log(JSON.stringify({id:job.id,calls,state:mode==='cancel'?'cancelled':'failed'}));}
}finally{await closeDatabase();}
}
