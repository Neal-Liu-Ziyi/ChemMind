import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {evaluatePaperRetrieval,baselinePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {retrieveHybridChunks,assertCurrentHybridSources} from '../apps/api/src/services/hybrid-chunk-service.mjs';
import {hybridCardSelection,hybridReactionSelection} from '../apps/api/src/services/hybrid-chunk-policy.mjs';
import {localEntityPlan} from '../apps/api/src/services/chemical-entity-policy.mjs';
import {explicitReactionMatch} from '../apps/api/src/services/reaction-pair-policy.mjs';
import {retrievalCaseInput} from '../apps/api/src/services/paper-evaluation-suite.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-evidence-context.mjs PROJECT_ID');
try{
 const library=await getProjectKnowledgeCards(projectId),suite=await loadPaperEvaluationSuite(),captures=new Map(),reports=[];
 for(const item of suite.cases){const testCase=retrievalCaseInput(item),plan=testCase.mode==='pair'?localEntityPlan(testCase.question):null;
  captures.set(testCase.id,await retrieveHybridChunks(projectId,{queryText:testCase.question,queries:testCase.terms||plan.entities.map(e=>e.name),entities:plan?.entities,documentIds:library.cards.map(c=>c.documentId)}));
 }
 const variants=[{name:'stable-fusion-single',rerank:false,maxUnits:1},{name:'stable-fusion-context',rerank:false,maxUnits:3},{name:'term-coverage-context',rerank:true,maxUnits:3}];
 for(const variant of variants){
  reports.push(await evaluatePaperRetrieval({cards:library.cards,suite,adapter:variant.name,retrieve:async({cards,testCase})=>{
   const plan=testCase.mode==='pair'?localEntityPlan(testCase.question):null;
   const hybrid=captures.get(testCase.id),baseline=baselinePaperRetrieval({cards,testCase});
   const selected=plan?hybridReactionSelection(cards,plan,hybrid):hybridCardSelection(hybrid.rows,5500,baseline.sources,{...variant,terms:testCase.terms,contextRows:hybrid.contextRows});
   await assertCurrentHybridSources(projectId,selected.sources,async()=>hybrid.contextRows);
   return {...selected,channels:Object.entries(hybrid.retrievalTrace.fusion.channels).filter(([,v])=>v.returned>0).map(([k])=>k),relations:plan?selected.sources.map(s=>({documentId:s.documentId,status:explicitReactionMatch(s,plan)?.status||'needs-review'})):[]};
  }}));
 }
 const summary=reports.map(r=>({strategy:r.adapter,cases:r.cases.map(c=>({id:c.id,at5:c.metrics[5],sourceViolations:c.sourceViolations.length,falseConfirmations:c.falseConfirmations.length,unavailableAnnotations:c.unavailableAnnotations.length,contextTokens:c.estimatedContextTokens,selectionMs:c.elapsedMs}))}));
 const directory=path.resolve('runtime/evaluations');await mkdir(directory,{recursive:true});const file=path.join(directory,`evidence-context-${Date.now()}.json`);
 await writeFile(file,JSON.stringify({summary,reports,channels:[...captures].map(([id,r])=>({id,trace:r.retrievalTrace})),limitations:['All variants share captured channels and current source-card v3 ordering.','Development seeds only; no independent held-out accuracy claim.','Model reranking and remote answer generation are not evaluated.','Reported selection latency excludes shared retrieval calls; local embeddings run once per question.']},null,2));
 console.log(JSON.stringify({file,summary,localEmbeddingCalls:captures.size,externalModelCalls:0}));
 if(reports.some(r=>r.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length)))process.exitCode=1;
}finally{await closeDatabase();}
