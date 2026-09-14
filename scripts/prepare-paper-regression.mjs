import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {freezeKnownPaperRegression,extendKnownPaperReferences} from '../apps/api/src/services/paper-regression-suite.mjs';
import {RERANK_MODEL,RERANK_REVISION} from '../apps/api/src/services/local-reranker-service.mjs';
const [projectId,parentFile,additionsFile]=process.argv.slice(2);if(!projectId||!parentFile)throw new Error('Supply project ID, the previous frozen suite and optional reference additions JSON');
try{
 const parentBytes=await readFile(parentFile),additionsBytes=additionsFile?await readFile(additionsFile):null,original=JSON.parse(parentBytes),previous=additionsBytes?extendKnownPaperReferences(original,JSON.parse(additionsBytes)):original,library=await getProjectKnowledgeCards(projectId);
 const sourceFiles={};for(const file of ['scripts/evaluate-local-reranker.mjs','apps/api/src/services/paper-retrieval-evaluation.mjs','apps/api/src/services/paper-evaluation-suite.mjs','apps/api/src/services/paper-query-policy.mjs','apps/api/src/services/evidence-context-policy.mjs','apps/api/src/services/hybrid-chunk-service.mjs','apps/api/src/services/hybrid-chunk-policy.mjs','apps/api/src/services/reranked-evidence-service.mjs','apps/api/src/services/local-reranker-service.mjs','services/reranker/worker.py'])sourceFiles[file]=createHash('sha256').update(await readFile(file)).digest('hex');
 const evaluationPlan={codeRevision:(await promisify(execFile)('git',['rev-parse','HEAD'])).stdout.trim(),candidateLimits:[0,24,48],model:RERANK_MODEL,modelRevision:RERANK_REVISION,sourceFiles,node:process.version};
 const suite=freezeKnownPaperRegression(previous,library.cards,{evaluationPlan});
 await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/paper-regression-');
 await writeFile(path.join(directory,'parent-suite.json'),additionsBytes?JSON.stringify(previous,null,2):parentBytes);await writeFile(path.join(directory,'corpus-cards.json'),JSON.stringify(library.cards,null,2));await writeFile(path.join(directory,'frozen-suite.json'),JSON.stringify(suite,null,2));
 if(additionsBytes){await writeFile(path.join(directory,'original-suite.json'),parentBytes);await writeFile(path.join(directory,'reference-additions.json'),additionsBytes);}
 console.log(JSON.stringify({directory,file:path.join(directory,'frozen-suite.json'),cases:suite.cases.length,documents:library.cards.length,corpusFingerprint:suite.corpusFingerprint,parentCorpusFingerprint:suite.regressionParent.corpusFingerprint,independentAcceptance:false}));
}finally{await closeDatabase();}
