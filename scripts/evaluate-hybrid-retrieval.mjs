import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {evaluatePaperRetrieval,baselinePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {retrieveHybridChunks} from '../apps/api/src/services/hybrid-chunk-service.mjs';
import {fuseChunkChannels,hybridCardSelection,hybridReactionSelection} from '../apps/api/src/services/hybrid-chunk-policy.mjs';
import {denseTopicSelection} from '../apps/api/src/services/chunk-retrieval-service.mjs';
import {localEntityPlan} from '../apps/api/src/services/chemical-entity-policy.mjs';
import {explicitReactionMatch} from '../apps/api/src/services/reaction-pair-policy.mjs';
const projectId=process.argv[2],suitePath=process.argv[3];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-hybrid-retrieval.mjs PROJECT_ID [SUITE_JSON]');
try{
 const library=await getProjectKnowledgeCards(projectId),suite=await loadPaperEvaluationSuite(suitePath&&path.resolve(suitePath)),captures=new Map(),reports=[];
 const variants=[{name:'T03-interleave'}, {name:'RRF-balanced-60',weights:{lexical:1,dense:1,entity:1},rankConstant:60},{name:'RRF-keyword-2-60',weights:{lexical:2,dense:1,entity:1},rankConstant:60},{name:'RRF-balanced-10',weights:{lexical:1,dense:1,entity:1},rankConstant:10}];
 for(const variant of variants){const report=await evaluatePaperRetrieval({cards:library.cards,suite,adapter:variant.name,retrieve:async({cards,testCase})=>{
  const plan=testCase.mode==='pair'?localEntityPlan(testCase.question):null;
  if(!captures.has(testCase.id))captures.set(testCase.id,await retrieveHybridChunks(projectId,{queryText:testCase.question,queries:testCase.terms||plan.entities.map(e=>e.name),entities:plan?.entities,documentIds:cards.map(c=>c.documentId)},{capture:true}));
  const captured=captures.get(testCase.id),baseline=baselinePaperRetrieval({cards,testCase});
  if(variant.name==='T03-interleave'){if(testCase.mode==='topic')return denseTopicSelection(cards,captured.channelResults.dense,baseline);const rank=new Map();for(const r of captured.channelResults.dense.rows)if(!rank.has(r.document_id))rank.set(r.document_id,rank.size);return {...baseline,sources:[...baseline.sources].sort((a,b)=>(rank.get(a.documentId)??Infinity)-(rank.get(b.documentId)??Infinity))};}
  const fusion=fuseChunkChannels(captured.scopeRows,captured.channelResults,variant),hybrid={...captured,rows:fusion.rows,retrievalTrace:{...captured.retrievalTrace,fusion:fusion.trace}};
  const selected=plan?hybridReactionSelection(cards,plan,hybrid):hybridCardSelection(fusion.rows,5500,baseline.sources);
  return {...selected,channels:Object.keys(fusion.trace.channels).filter(k=>fusion.trace.channels[k].returned>0),relations:plan?selected.sources.map(s=>({documentId:s.documentId,status:explicitReactionMatch(s,plan)?.status||'needs-review'})):[]};
 }});reports.push(report);}
 const summary=reports.map(r=>({strategy:r.adapter,cases:r.cases.map(c=>({id:c.id,knownRecall5:c.metrics[5].knownPositiveRecall,evidenceRecall5:c.metrics[5].knownEvidenceRecall,unjudged:c.metrics[5].unjudged,violations:c.sourceViolations.length,falseConfirmations:c.falseConfirmations.length}))}));
 const directory=path.resolve('runtime/evaluations');await mkdir(directory,{recursive:true});const file=path.join(directory,`hybrid-comparison-${Date.now()}.json`);await writeFile(file,JSON.stringify({reports,summary,channelRuns:[...captures].map(([id,r])=>({id,trace:r.retrievalTrace})),scope:'RRF variants share captured keyword/dense/entity pools. The T03-style compatibility baseline uses its original source-card selector with the captured dense pool. Development seeds only; timings do not compare end-to-end repeated channel execution. No PPT or remote generation.'},null,2));
 console.log(JSON.stringify({file,summary,localEmbeddingCalls:captures.size}));if(reports.some(r=>r.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length)))process.exitCode=1;
}finally{await closeDatabase();}
