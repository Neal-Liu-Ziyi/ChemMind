import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {getProjectKnowledgeCards,readCardAssessments} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {rankProjectChunks} from '../apps/api/src/services/chunk-dense-service.mjs';
import {denseTopicSelection} from '../apps/api/src/services/chunk-retrieval-service.mjs';
import {baselinePaperRetrieval,evaluatePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {executeChatWorkflow} from '../apps/api/src/services/research-chat-service.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-chunk-retrieval.mjs PROJECT_ID');
try{
 const library=await getProjectKnowledgeCards(projectId),suite=await loadPaperEvaluationSuite(),traces=[];
 const report=await evaluatePaperRetrieval({cards:library.cards,suite,adapter:'chunk-dense-with-existing-evidence',retrieve:async({cards,testCase})=>{
  const baseline=baselinePaperRetrieval({cards,testCase});const dense=await rankProjectChunks(projectId,{queryText:testCase.question,documentIds:cards.map(c=>c.documentId),maxResults:48});traces.push(dense.trace);
  if(testCase.mode==='topic')return {...denseTopicSelection(cards,dense,baseline),channels:['keyword','chunk-dense']};
  const order=new Map();for(const row of dense.rows)if(!order.has(row.document_id))order.set(row.document_id,order.size);
  return {...baseline,sources:[...baseline.sources].sort((a,b)=>(order.get(a.documentId)??Infinity)-(order.get(b.documentId)??Infinity)),channels:['entity-alias','chunk-dense']};
 }});
 // Exercise the actual chat dispatcher and local vectors, without purchasing a
 // remote language-model call. Exact source statements/cache remain available.
 const answer=await executeChatWorkflow({id:'local-dense-acceptance',projectId,sequence:1,language:'zh',sourceMode:'imported',onlineAllowed:false,attachmentIds:[],message:'哪些论文直接研究苯甲酸与乙醇'},
 {getKnowledgeCards:async()=>library,rankDenseChunks:rankProjectChunks,readCardAssessments,saveCardAssessment:async()=>{},progress:async()=>{},generate:async()=>{throw Object.assign(new Error('External generation excluded from local acceptance'),{code:'MODEL_PROVIDER_REQUEST_FAILED',details:{modelExecutionStarted:false}});}});
 const output={report,traces,chat:{providers:answer.searchExecution.providers,citations:answer.citations.map(c=>({documentId:c.documentId,chunkId:c.chunkId,pages:c.pages})),partial:answer.partial},externalModelCalls:0,localEmbeddingCalls:traces.length+(answer.chunkRetrieval||[]).filter(t=>t.used).length,limitations:['Developer seed, not held-out accuracy.','Remote answer generation intentionally not invoked.']};
 const directory=path.resolve('runtime/evaluations');await mkdir(directory,{recursive:true});const file=path.join(directory,`chunk-dense-${Date.now()}.json`);await writeFile(file,JSON.stringify(output,null,2));
 console.log(JSON.stringify({file,cases:report.cases.map(c=>({id:c.id,at5:c.metrics[5],sourceViolations:c.sourceViolations.length})),chat:output.chat,localEmbeddingCalls:output.localEmbeddingCalls,externalModelCalls:0}));
 if(!output.chat.providers.includes('chunk-dense')||report.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length))process.exitCode=1;
}finally{await closeDatabase();}
