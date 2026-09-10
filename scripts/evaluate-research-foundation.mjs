import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {localEntityPlan} from '../apps/api/src/services/chemical-entity-policy.mjs';
import {selectReactionEvidence,explicitReactionMatch} from '../apps/api/src/services/reaction-pair-policy.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-research-foundation.mjs PROJECT_ID');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try{
 const fixture=JSON.parse(await readFile(path.join(root,'tests/fixtures/research-foundation-baseline.json'),'utf8'));
 const started=Date.now(),library=await getProjectKnowledgeCards(projectId),cases=[];
 for(const c of fixture.realLiteratureCases){
  const target=library.cards.find(card=>card.title===c.title);
  if(!target){cases.push({id:c.id,status:'source-unavailable',title:c.title});continue;}
  const plan=localEntityPlan(c.question),retrieved=selectReactionEvidence(library.cards,plan),source=retrieved.sources.find(s=>s.documentId===target.documentId);
  const relation=source?explicitReactionMatch(source,plan):null;
  const quoteAvailable=target.excerpts.some(e=>e.text.includes(c.quote)&&e.pages.includes(c.page));
  const passed=quoteAvailable&&relation?.status==='confirmed'&&relation.evidence.some(e=>e.quote===c.quote&&e.pages.includes(c.page));
  cases.push({id:c.id,status:passed?'passed':'needs-review',documentId:target.documentId,sourceSetId:target.setId,quoteAvailable,returned:!!source,pages:relation?.evidence.flatMap(e=>e.pages)||[],candidateCount:retrieved.candidates});
 }
 const report={version:fixture.version,createdAt:new Date().toISOString(),projectId,kind:'offline-positive-source-baseline',reviewStatus:fixture.reviewStatus,scope:fixture.coverage,cases,knownPositiveChecksPassed:cases.filter(c=>c.status==='passed').length,knownPositiveChecksTotal:cases.length,elapsedMs:Date.now()-started,externalModelCalls:0,formalResearchRecordsWritten:false,limitations:['Not an exhaustive recall/precision benchmark.','No new experiment was performed.','The feedback loop still needs reviewed historical data and later-stage integration.']};
 const directory=path.join(root,'runtime/evaluations');await mkdir(directory,{recursive:true});const filename=path.join(directory,`research-foundation-${Date.now()}.json`);await writeFile(filename,JSON.stringify(report,null,2));
 console.log(JSON.stringify({report:filename,passed:report.knownPositiveChecksPassed,total:cases.length,externalModelCalls:0,elapsedMs:report.elapsedMs}));
 if(cases.some(c=>c.status!=='passed'))process.exitCode=1;
}finally{await closeDatabase();}
