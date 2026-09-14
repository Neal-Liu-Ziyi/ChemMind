import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {evaluatePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
const [projectId,suitePath]=process.argv.slice(2);
if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-paper-retrieval.mjs PROJECT_ID [REVIEWED_SUITE_JSON]');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const implementationFiles=['scripts/evaluate-paper-retrieval.mjs','apps/api/src/services/paper-retrieval-evaluation.mjs','apps/api/src/services/paper-evaluation-suite.mjs','apps/api/src/services/paper-query-policy.mjs','apps/api/src/services/reaction-pair-policy.mjs','apps/api/src/services/chemical-entity-policy.mjs','apps/api/src/services/evidence-context-policy.mjs'];
const implementationHashes=()=>Promise.all(implementationFiles.map(async file=>[file,createHash('sha256').update(await readFile(path.join(root,file))).digest('hex')]));
try{
 const suite=await loadPaperEvaluationSuite(suitePath&&path.resolve(suitePath));
 const library=await getProjectKnowledgeCards(projectId),before=await implementationHashes(),report=await evaluatePaperRetrieval({cards:library.cards,suite});
 if(JSON.stringify(before)!==JSON.stringify(await implementationHashes()))throw new Error('Evaluation implementation changed during scoring');
 report.executionCodeHashes=Object.fromEntries(before);
 report.projectId=projectId;report.createdAt=new Date().toISOString();report.pendingDocuments=library.pending;report.suiteVersion=suite.version;
 const folder=path.join(root,'runtime/evaluations');await mkdir(folder,{recursive:true});
 const file=path.join(folder,`paper-retrieval-${Date.now()}.json`);await writeFile(file,JSON.stringify(report,null,2),{flag:'wx'});
 console.log(JSON.stringify({report:file,documents:report.documentCount,heldOutAcceptanceEligible:report.heldOutAcceptanceEligible,cases:report.cases.map(c=>({id:c.id,at5:c.metrics[5],falseConfirmations:c.falseConfirmations.length,sourceViolations:c.sourceViolations.length,unavailableAnnotations:c.unavailableAnnotations.length,elapsedMs:Math.round(c.elapsedMs)})),externalModelCalls:0}));
 if(report.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length))process.exitCode=1;
}finally{await closeDatabase();}
