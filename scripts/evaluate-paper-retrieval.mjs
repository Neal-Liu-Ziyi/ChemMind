import {mkdir,writeFile,readFile,open,link,unlink} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {evaluatePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {evaluationHash} from '../apps/api/src/services/paper-evaluation-suite.mjs';
const [projectId,suitePath]=process.argv.slice(2);
if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-paper-retrieval.mjs PROJECT_ID [REVIEWED_SUITE_JSON]');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const implementationFiles=['scripts/evaluate-paper-retrieval.mjs','apps/api/src/services/paper-retrieval-evaluation.mjs','apps/api/src/services/paper-evaluation-suite.mjs','apps/api/src/services/paper-query-policy.mjs','apps/api/src/services/reaction-pair-policy.mjs','apps/api/src/services/chemical-entity-policy.mjs','apps/api/src/services/evidence-context-policy.mjs','apps/api/src/services/literature-semantic-policy.mjs','apps/api/src/services/literature-analysis-policy.mjs','apps/api/src/services/literature-chunk-policy.mjs'];
const implementationHashes=()=>Promise.all(implementationFiles.map(async file=>[file,createHash('sha256').update(await readFile(path.join(root,file))).digest('hex')]));
try{
 const suite=await loadPaperEvaluationSuite(suitePath&&path.resolve(suitePath));
 const referenceSnapshot=structuredClone(suite),referenceHash=evaluationHash(referenceSnapshot);
 const library=await getProjectKnowledgeCards(projectId),corpusBytes=Buffer.from(JSON.stringify(library.cards)),corpusHash=createHash('sha256').update(corpusBytes).digest('hex'),before=await implementationHashes(),report=await evaluatePaperRetrieval({cards:library.cards,suite:referenceSnapshot});
 if(JSON.stringify(before)!==JSON.stringify(await implementationHashes()))throw new Error('Evaluation implementation changed during scoring');
 if(evaluationHash(referenceSnapshot)!==referenceHash)throw new Error('Evaluation references changed during scoring');
 if(createHash('sha256').update(JSON.stringify(library.cards)).digest('hex')!==corpusHash)throw new Error('Evaluation corpus changed during scoring');
 report.reference={version:'paper-evaluation-reference-v1',suiteHash:referenceHash,sourcePath:suitePath?path.resolve(suitePath):null,snapshot:referenceSnapshot};
 report.executionCodeHashes=Object.fromEntries(before);
 report.projectId=projectId;report.createdAt=new Date().toISOString();report.pendingDocuments=library.pending;report.suiteVersion=suite.version;
 const folder=path.join(root,'runtime/evaluations');await mkdir(folder,{recursive:true});
 const corpusFile=`input-corpora/${corpusHash}.json`,corpusPath=path.join(folder,corpusFile);await mkdir(path.dirname(corpusPath),{recursive:true});
 let existing;try{existing=await readFile(corpusPath);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(!existing){
  const temporary=path.join(path.dirname(corpusPath),`.${randomUUID()}.tmp`),handle=await open(temporary,'wx');
  try{await handle.writeFile(corpusBytes);await handle.close();try{await link(temporary,corpusPath);}catch(error){if(error.code!=='EEXIST')throw error;}}
  finally{await handle.close();await unlink(temporary);}
 }
 if(createHash('sha256').update(existing||await readFile(corpusPath)).digest('hex')!==corpusHash)throw new Error('Retained corpus hash mismatch');
 report.inputCorpus={file:corpusFile,sha256:corpusHash};report.executionRuntime={node:process.version,platform:process.platform,arch:process.arch};
 const file=path.join(folder,`paper-retrieval-${Date.now()}.json`);await writeFile(file,JSON.stringify(report,null,2),{flag:'wx'});
 console.log(JSON.stringify({report:file,documents:report.documentCount,heldOutAcceptanceEligible:report.heldOutAcceptanceEligible,cases:report.cases.map(c=>({id:c.id,at5:c.metrics[5],falseConfirmations:c.falseConfirmations.length,sourceViolations:c.sourceViolations.length,unavailableAnnotations:c.unavailableAnnotations.length,elapsedMs:Math.round(c.elapsedMs)})),externalModelCalls:0}));
 if(report.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length))process.exitCode=1;
}finally{await closeDatabase();}
