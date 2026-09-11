import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {evaluatePaperRetrieval,baselinePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {retrievalCaseInput} from '../apps/api/src/services/paper-evaluation-suite.mjs';
import {retrieveHybridChunks,assertCurrentHybridSources} from '../apps/api/src/services/hybrid-chunk-service.mjs';
import {selectRerankedEvidence} from '../apps/api/src/services/reranked-evidence-service.mjs';
import {LocalReranker,localRerankerSettings} from '../apps/api/src/services/local-reranker-service.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-local-reranker.mjs PROJECT_ID');
const worker=new LocalReranker({...localRerankerSettings(),timeoutMs:180000});
try{
 const library=await getProjectKnowledgeCards(projectId),all=await loadPaperEvaluationSuite(),suite={...all,cases:all.cases.filter(c=>c.mode==='topic')},captures=new Map(),reports=[],traces=[];
 for(const item of suite.cases){const c=retrievalCaseInput(item);captures.set(c.id,await retrieveHybridChunks(projectId,{queryText:c.question,queries:c.terms,documentIds:library.cards.map(c=>c.documentId)}));}
 for(const candidateLimit of [0,24,48]){
  const settings={...localRerankerSettings(),mode:candidateLimit?'enabled':'disabled',candidateLimit:candidateLimit||24,timeoutMs:180000};
  reports.push(await evaluatePaperRetrieval({cards:library.cards,suite,adapter:candidateLimit?`qwen3-reranker-${candidateLimit}`:'term-coverage-baseline',retrieve:async({cards,testCase})=>{
   const hybrid=captures.get(testCase.id),baseline=baselinePaperRetrieval({cards,testCase});
   const selected=await selectRerankedEvidence(hybrid,{queryText:testCase.question,terms:testCase.terms,keywordSources:baseline.sources},{settings,score:(q,c,o)=>worker.score(q,c,o)});
   await assertCurrentHybridSources(projectId,selected.sources,async()=>hybrid.contextRows);
   traces.push({caseId:testCase.id,candidateLimit,trace:selected.rerankTrace});
   console.log(JSON.stringify({caseId:testCase.id,candidateLimit,status:selected.rerankTrace.status,durationMs:selected.rerankTrace.durationMs,first:selected.sources[0]?.title}));
   return {...selected,channels:['keyword','dense',...(selected.rerankTrace.applied?['local-reranker']:[])]};
  }}));
 }
 const summary=reports.map(r=>({strategy:r.adapter,cases:r.cases.map(c=>({id:c.id,at5:c.metrics[5],contextTokens:c.estimatedContextTokens,elapsedMs:c.elapsedMs,sourceViolations:c.sourceViolations.length,falseConfirmations:c.falseConfirmations.length,unavailableAnnotations:c.unavailableAnnotations.length}))}));
 const directory=path.resolve('runtime/evaluations');await mkdir(directory,{recursive:true});const file=path.join(directory,`local-reranker-${Date.now()}.json`);
 await writeFile(file,JSON.stringify({reports,summary,traces,limitations:['Three existing developer topic queries only, not independent held-out accuracy.','Pair verification is deliberately unchanged.','All configurations use identical captured retrieval candidates.','Elapsed time includes scoring/selection and cold model loading on its first use, but not initial shared retrieval.','No remote inference or final answer generation.']},null,2));
 console.log(JSON.stringify({file,summary}));
 if(reports.some(r=>r.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length))||traces.some(t=>t.candidateLimit&&t.trace.status!=='completed'))process.exitCode=1;
}finally{worker.stop();await closeDatabase();}
