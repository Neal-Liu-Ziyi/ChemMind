import {mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {loadPaperEvaluationSuite} from './paper-evaluation-inputs.mjs';
import {evaluatePaperRetrieval,baselinePaperRetrieval,corpusFingerprint} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {retrievalCaseInput,validateEvaluationSuite} from '../apps/api/src/services/paper-evaluation-suite.mjs';
import {retrieveHybridChunks,assertCurrentHybridSources} from '../apps/api/src/services/hybrid-chunk-service.mjs';
import {selectRerankedEvidence} from '../apps/api/src/services/reranked-evidence-service.mjs';
import {LocalReranker,localRerankerSettings,RERANK_REVISION} from '../apps/api/src/services/local-reranker-service.mjs';
import {summarizeRerankerEvaluation} from '../apps/api/src/services/reranker-evaluation-policy.mjs';
const projectId=process.argv[2],suiteFile=process.argv[3];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/evaluate-local-reranker.mjs PROJECT_ID [FROZEN_SUITE_JSON]');
const worker=new LocalReranker({...localRerankerSettings(),timeoutMs:180000});
try{
 const library=await getProjectKnowledgeCards(projectId),all=await loadPaperEvaluationSuite(suiteFile),suite=suiteFile?all:{...all,cases:all.cases.filter(c=>c.mode==='topic')},captures=new Map(),reports=[],traces=[];
 validateEvaluationSuite(suite);
 const initialCorpus=corpusFingerprint(library.cards);
 if(suite.cases.some(c=>c.mode!=='topic'))throw new Error('Reranker evaluation requires a topic-only suite; do not silently alter a frozen suite');
 if(suite.corpusFingerprint&&suite.corpusFingerprint!==corpusFingerprint(library.cards))throw new Error('Frozen corpus changed; recheck sources before scoring');
 if((suite.evaluationSnapshot||suite.regressionSnapshot)&&(suite.evaluationPlan.modelRevision!==RERANK_REVISION||JSON.stringify(suite.evaluationPlan.candidateLimits)!=='[0,24,48]'))throw new Error('Frozen scoring plan does not match this runner');
 const regression=!!suite.regressionSnapshot||suite.cases.some(c=>c.split==='development');
 const verifyCode=async()=>{if(!suite.regressionSnapshot)return;const files=suite.evaluationPlan.sourceFiles;if(!files||!Object.keys(files).length)throw new Error('Missing regression code bindings');for(const [file,expected] of Object.entries(files)){if(!/^(?:apps\/api\/src\/services\/[a-z-]+\.mjs|services\/reranker\/worker\.py|scripts\/evaluate-local-reranker\.mjs)$/.test(file)||!/^[a-f0-9]{64}$/.test(expected)||createHash('sha256').update(await readFile(path.resolve(file))).digest('hex')!==expected)throw new Error('Frozen regression code changed');}};
 await verifyCode();
 const directory=path.resolve('runtime/evaluations');await mkdir(directory,{recursive:true});const runId=Date.now(),file=path.join(directory,`local-reranker-${runId}.json`);
 // Store the exact pre-scoring input independently of results, including its hash.
 await writeFile(path.join(directory,`local-reranker-${runId}-input.json`),JSON.stringify({suite,cards:library.cards,corpusFingerprint:corpusFingerprint(library.cards),startedAt:new Date().toISOString(),candidateLimits:[0,24,48]},null,2),{flag:'wx'});
 for(const item of suite.cases){const c=retrievalCaseInput(item),capture=await retrieveHybridChunks(projectId,{queryText:c.question,queries:c.terms,documentIds:library.cards.map(c=>c.documentId)});captures.set(c.id,capture);}
 await writeFile(path.join(directory,`local-reranker-${runId}-captures.json`),JSON.stringify(Object.fromEntries(captures)),{flag:'wx'});
 if([...captures.values()].some(c=>['keyword','dense'].some(channel=>c.retrievalTrace.fusion.channels[channel].status!=='completed')))throw new Error('Required comparison retrieval channel unavailable; captures retained');
 for(const candidateLimit of [0,24,48]){
  const settings={...localRerankerSettings(),mode:candidateLimit?'enabled':'disabled',candidateLimit:candidateLimit||24,timeoutMs:180000};
  reports.push(await evaluatePaperRetrieval({cards:library.cards,suite,adapter:candidateLimit?`qwen3-reranker-${candidateLimit}`:'term-coverage-baseline',retrieve:async({cards,testCase})=>{
   const hybrid=captures.get(testCase.id),baseline=baselinePaperRetrieval({cards,testCase});
   const selected=await selectRerankedEvidence(hybrid,{queryText:testCase.question,terms:testCase.terms,keywordSources:baseline.sources},{settings,score:(q,c,o)=>worker.score(q,c,o)});
   await assertCurrentHybridSources(projectId,selected.sources);
   traces.push({caseId:testCase.id,candidateLimit,trace:selected.rerankTrace,selectedSources:selected.sources});
   await writeFile(path.join(directory,`local-reranker-${runId}-checkpoint.json`),JSON.stringify({complete:false,traces}));
   console.log(JSON.stringify({caseId:testCase.id,candidateLimit,status:selected.rerankTrace.status,durationMs:selected.rerankTrace.durationMs,first:selected.sources[0]?.title}));
   return {...selected,channels:[...Object.entries(hybrid.retrievalTrace.fusion.channels).filter(([,s])=>s.status==='completed').map(([name])=>name),...(selected.rerankTrace.applied?['local-reranker']:[])]};
  }}));
 }
 await verifyCode();if(corpusFingerprint((await getProjectKnowledgeCards(projectId)).cards)!==initialCorpus)throw new Error('Corpus changed during scoring; partial results retained');
 const summary=reports.map(r=>({strategy:r.adapter,cases:r.cases.map(c=>({id:c.id,at5:c.metrics[5],knownEvidenceRanks:c.knownEvidenceRanks,contextTokens:c.estimatedContextTokens,elapsedMs:c.elapsedMs,sourceViolations:c.sourceViolations.length,falseConfirmations:c.falseConfirmations.length,unavailableAnnotations:c.unavailableAnnotations.length}))}));
 const comparison=summarizeRerankerEvaluation(reports,suite),diagnostics=[];
 for(const report of reports)for(const c of report.cases){const testCase=suite.cases.find(t=>t.id===c.id),hybrid=captures.get(c.id),trace=traces.find(t=>t.caseId===c.id&&(report.adapter==='term-coverage-baseline'?t.candidateLimit===0:report.adapter.endsWith('-'+t.candidateLimit)))?.trace;
  for(const a of testCase.annotations){const card=library.cards.find(d=>a.documentId?d.documentId===a.documentId:d.title===a.title),units=card.excerpts.filter(e=>e.text.includes(a.quote)&&e.pages.includes(a.page));const known=c.knownEvidenceRanks.find(k=>k.documentId===card.documentId);
   diagnostics.push({strategy:report.adapter,caseId:c.id,documentId:card.documentId,matchingChunks:units.map(u=>u.chunkId),inFusedCandidates:hybrid.rows.some(r=>units.some(u=>u.chunkId===r.id)),inScoredCandidates:trace?.scores?trace.scores.some(r=>units.some(u=>u.chunkId===r.chunkId)):null,...known});
  }
 }
 const limitations=['Known-positive, partial-corpus judgments: no full recall/precision or independent human review claim.','New frozen question families are separate from earlier development cases; using outcomes for tuning requires a new holdout.','Fixed English terms isolate retrieval/reranking; query translation and final answer generation are not evaluated.','All configurations use identical captured retrieval candidates.','Elapsed time includes scoring/selection and cold model loading on its first use, but not initial shared retrieval.','Pair verification and PPT acceptance are not part of this run.'];
 if(regression)limitations[1]='Previously exposed questions are reused for development regression, not a new independent holdout.';
 await writeFile(file,JSON.stringify({reports,summary,traces,comparison,diagnostics,inputSnapshot:suite.regressionSnapshot||suite.evaluationSnapshot||null,limitations},null,2));
 const boundaries=['仅核对部分正例，不代表整库召回率、准确率或独立人工审阅。','新问题及原句在评分前冻结；若用本次结果调参，需要另建留出题。','固定英文检索词用于隔离检索与重排序效果；不评测查询翻译或最终回答生成。','各配置使用完全相同的已召回候选。','耗时包含评分与证据选择；首次调用含模型加载，不含共同的初始召回。','不涉及反应组合核查、实验效果或 PPT 最终验收。'];
 if(regression)boundaries[1]='已暴露的问题仅用于当前语料回归，不作为新的独立留出题。';
 const lines=[regression?'# 本地重排序已知案例回归':'# 本地重排序独立问题评测','',`问题数：${suite.cases.length}；问题族：${new Set(suite.cases.map(c=>c.groupId||c.id)).size}。`,`输入快照：${suite.regressionSnapshot?.hash||suite.evaluationSnapshot?.hash||'开发案例，未冻结'}。`,'','这里只统计已核对的正例和原句命中，不代表整库准确率。','', '| 配置 | 已知论文 Top-5 | 已知原句 Top-5 | 按问题族平均原句 Top-5 | 中位耗时 |','| --- | --- | --- | --- | --- |',...comparison.strategies.map(s=>`| ${s.strategy} | ${s.documentHits5}/${s.cases} | ${s.evidenceHits5}/${s.cases} | ${s.familyMeanEvidenceRecall5.toFixed(3)} | ${(s.medianElapsedMs/1000).toFixed(2)} 秒 |`),'','## 逐题结果','', '| 问题 | 规则：论文/原句名次 | 24 候选：论文/原句名次 | 48 候选：论文/原句名次 |','| --- | --- | --- | --- |',...suite.cases.map(c=>`| ${c.question.replaceAll('|','/')} | ${reports.map(r=>{const ranks=r.cases.find(t=>t.id===c.id).knownEvidenceRanks;return ranks.map(k=>`${k.documentRank??'未选中'}/${k.evidenceRank??'未选中'}`).join('；');}).join(' | ')} |`),'','## 验证范围','',...boundaries.map(l=>`- ${l}`),''];
 const markdown=file.replace(/\.json$/,'.md');await writeFile(markdown,lines.join('\n'));
 console.log(JSON.stringify({file,markdown,comparison}));
 if(reports.some(r=>r.cases.some(c=>c.sourceViolations.length||c.falseConfirmations.length||c.unavailableAnnotations.length))||traces.some(t=>t.candidateLimit&&t.trace.status!=='completed'))process.exitCode=1;
}finally{worker.stop();await closeDatabase();}
