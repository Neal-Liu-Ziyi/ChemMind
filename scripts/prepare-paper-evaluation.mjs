import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {corpusFingerprint} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {assertReviewedCorpus,sealEvaluationSuite,validateEvaluationSuite,prepareEvaluationReviewDraft} from '../apps/api/src/services/paper-evaluation-suite.mjs';
import {buildPaperReviewHtml} from '../apps/api/src/services/paper-evaluation-review.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
const [projectId,action='review',file]=process.argv.slice(2);
if(!projectId||!['review','freeze'].includes(action)||action==='freeze'&&!file)throw new Error('Usage: node --env-file-if-exists=.env scripts/prepare-paper-evaluation.mjs PROJECT_ID review|freeze [SUITE_JSON]');
try{
 const {cards,pending}=await getProjectKnowledgeCards(projectId);if(pending.length)throw new Error('Corpus preparation incomplete; finish source cards before preparing a frozen review');
 let suite=await loadPaperEvaluationSuite(file);const fingerprint=corpusFingerprint(cards);validateEvaluationSuite(suite);
 const directory=path.resolve('runtime/evaluations',`paper-review-${Date.now()}`);await mkdir(directory,{recursive:true});
 if(action==='freeze'){assertReviewedCorpus(suite,cards,fingerprint);suite=sealEvaluationSuite(suite);const target=path.join(directory,'frozen-suite.json');await writeFile(target,JSON.stringify(suite,null,2));console.log(JSON.stringify({file:target,seal:suite.seal.hash,cases:suite.cases.length,externalModelCalls:0}));}
 else{if(suite.corpusFingerprint&&suite.corpusFingerprint!==fingerprint)throw new Error('Suite belongs to a changed corpus; do not silently rebind old judgments');await writeFile(path.join(directory,'source-suite.json'),JSON.stringify(suite,null,2),{flag:'wx'});const sourceSuite={...suite,corpusFingerprint:fingerprint};suite=prepareEvaluationReviewDraft(sourceSuite);const target=path.join(directory,'review.html');await writeFile(target,buildPaperReviewHtml({suite:sourceSuite,cards,projectId}));await writeFile(path.join(directory,'suite-template.json'),JSON.stringify(suite,null,2));console.log(JSON.stringify({file:target,documents:cards.length,cases:suite.cases.length,externalModelCalls:0}));}
}finally{await closeDatabase();}
