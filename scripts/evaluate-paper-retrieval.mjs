import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {evaluatePaperRetrieval} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
const [projectId,suitePath]=process.argv.slice(2);
if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-paper-retrieval.mjs PROJECT_ID [REVIEWED_SUITE_JSON]');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try{
 let suite;
 if(suitePath)suite=JSON.parse(await readFile(path.resolve(suitePath),'utf8'));
 else{
  const seeds=JSON.parse(await readFile(path.join(root,'tests/fixtures/research-foundation-baseline.json'),'utf8'));
  suite=JSON.parse(await readFile(path.join(root,'tests/fixtures/paper-retrieval-topics.json'),'utf8'));
  const annotations=seeds.realLiteratureCases.map(c=>({title:c.title,page:c.page,quote:c.quote,relevance:'relevant',relation:'confirmed'}));
  suite.cases.unshift(...seeds.realLiteratureCases.map((c,i)=>({id:`PAIR-QUERY-${i+1}`,mode:'pair',question:c.question,split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations})));
 }
 const library=await getProjectKnowledgeCards(projectId),report=await evaluatePaperRetrieval({cards:library.cards,suite});
 report.projectId=projectId;report.createdAt=new Date().toISOString();report.pendingDocuments=library.pending;report.suiteVersion=suite.version;
 const folder=path.join(root,'runtime/evaluations');await mkdir(folder,{recursive:true});
 const file=path.join(folder,`paper-retrieval-${Date.now()}.json`);await writeFile(file,JSON.stringify(report,null,2));
 console.log(JSON.stringify({report:file,documents:report.documentCount,heldOutAcceptanceEligible:report.heldOutAcceptanceEligible,cases:report.cases.map(c=>({id:c.id,at5:c.metrics[5],falseConfirmations:c.falseConfirmations.length,sourceViolations:c.sourceViolations.length,unavailableAnnotations:c.unavailableAnnotations.length,elapsedMs:Math.round(c.elapsedMs)})),externalModelCalls:0}));
 if(report.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length))process.exitCode=1;
}finally{await closeDatabase();}
