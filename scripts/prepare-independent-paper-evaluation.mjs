import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {freezeIndependentEvaluation} from '../apps/api/src/services/paper-evaluation-suite.mjs';
import {corpusFingerprint} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {pagesForSourceText} from '../apps/api/src/services/evidence-context-policy.mjs';
import {RERANK_MODEL,RERANK_REVISION} from '../apps/api/src/services/local-reranker-service.mjs';
const [projectId,draftPath]=process.argv.slice(2);
if(!projectId||!draftPath)throw new Error('Usage: node --env-file-if-exists=.env scripts/prepare-independent-paper-evaluation.mjs PROJECT_ID DRAFT_JSON');
try{
 const draft=JSON.parse(await readFile(draftPath,'utf8')),library=await getProjectKnowledgeCards(projectId),known=await loadPaperEvaluationSuite();
 const cases=draft.cases.map(c=>({...c,mode:'topic',split:'held-out',exposure:'evaluation-only',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:c.annotations.map(a=>{
  const matches=library.cards.filter(card=>a.documentId?card.documentId===a.documentId:card.title===a.title);if(matches.length!==1)throw new Error(`Missing or ambiguous paper in ${c.id}`);
  const card=matches[0],excerpts=card.excerpts.filter(e=>e.text.includes(a.quote));if(!excerpts.length)throw new Error(`Source quotation does not match in ${c.id}`);
  const pages=[...new Set(excerpts.flatMap(e=>pagesForSourceText(e,a.quote)))],page=a.page??draft.verifiedPages?.[c.id]??(pages.length===1?pages[0]:null);
  if(!Number.isInteger(page)||!pages.includes(page))throw new Error(`Specify a verified source page in ${c.id}`);
  const relevance=a.relevance??'relevant';if(!['relevant','irrelevant'].includes(relevance))throw new Error(`Invalid relevance judgment in ${c.id}`);
  return {...a,title:card.title,documentId:card.documentId,page,relevance,verification:a.verification||'Exact saved parser text and source mapping checked; scientific/full-PDF review not attested'};
 })}));
 const payload={version:'independent-paper-topics-v1',corpusFingerprint:corpusFingerprint(library.cards),createdAt:new Date().toISOString(),curation:'Developer-authored questions and source-checked relevance judgments; incomplete corpus judgments',evaluationPlan:{codeRevision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),candidateLimits:[0,24,48],model:RERANK_MODEL,modelRevision:RERANK_REVISION,parameters:'Existing production ranking, prompts and context limits; no tuning on these outcomes'},cases};
 const earlier=[];
 for(const dir of await readdir(path.resolve('runtime/evaluations'),{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return [];throw error;})){
  if(dir.isDirectory()&&dir.name.startsWith('independent-'))earlier.push(JSON.parse(await readFile(path.resolve('runtime/evaluations',dir.name,'frozen-suite.json'),'utf8')));
 }
 const suite=freezeIndependentEvaluation(payload,[known,...earlier]);
 const directory=path.resolve('runtime/evaluations/independent-'+Date.now());await mkdir(directory,{recursive:true});const file=path.join(directory,'frozen-suite.json');await writeFile(file,JSON.stringify(suite,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({file,cases:cases.length,families:new Set(cases.map(c=>c.groupId)).size,snapshot:suite.evaluationSnapshot.hash,fullCorpusJudgments:false}));
}finally{await closeDatabase();}
