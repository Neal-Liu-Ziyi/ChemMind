import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {evaluatePaperRetrieval,corpusFingerprint} from '../apps/api/src/services/paper-retrieval-evaluation.mjs';
import {validateEvaluationSuite,retrievalCaseInput} from '../apps/api/src/services/paper-evaluation-suite.mjs';
const [reportFile,suiteFile]=process.argv.slice(2);
if(!reportFile||!suiteFile)throw new Error('Supply the retained reranker report and its new development-regression suite.');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex'),originalBytes=await readFile(reportFile),suiteBytes=await readFile(suiteFile),parentBytes=await readFile(path.join(path.dirname(suiteFile),'parent-suite.json')),corpusBytes=await readFile(path.join(path.dirname(suiteFile),'corpus-cards.json'));
const original=JSON.parse(originalBytes),suite=validateEvaluationSuite(JSON.parse(suiteBytes)),parent=validateEvaluationSuite(JSON.parse(parentBytes)),cards=JSON.parse(corpusBytes);
assert.ok(suite.regressionSnapshot&&suite.cases.every(c=>c.split==='development'&&c.exposure==='development-used'));
assert.equal(suite.regressionParent.snapshotHash,original.inputSnapshot.hash);
assert.deepEqual(suite.cases.map(retrievalCaseInput),parent.cases.map(retrievalCaseInput));
assert.equal(corpusFingerprint(cards),suite.corpusFingerprint);
const codeFiles={};for(const name of ['apps/api/src/services/paper-retrieval-evaluation.mjs','apps/api/src/services/paper-evaluation-suite.mjs']){codeFiles[name]=digest(await readFile(name));assert.equal(codeFiles[name],suite.evaluationPlan.sourceFiles[name]);}
const reports=[];
for(const prior of original.reports){
 assert.equal(prior.corpusFingerprint,suite.corpusFingerprint);
 const candidateLimit=prior.adapter==='term-coverage-baseline'?0:Number(prior.adapter.match(/-(24|48)$/)?.[1]);assert.ok([0,24,48].includes(candidateLimit));
 const report=await evaluatePaperRetrieval({cards,suite,adapter:prior.adapter,retrieve:({testCase})=>{
  const found=original.traces.filter(t=>t.caseId===testCase.id&&t.candidateLimit===candidateLimit);assert.equal(found.length,1);
  const selected=found[0].selectedSources,previous=prior.cases.find(c=>c.id===testCase.id);assert.ok(previous);
  assert.deepEqual([...new Set(selected.map(s=>s.documentId))],previous.returnedDocumentIds);
  return {sources:selected,channels:previous.channels};
 }});
 reports.push({...report,externalModelCalls:0,modelTokens:0,timingScope:'Offline rescoring only; these elapsed times are not model inference latency.'});
}
const summary=reports.map(r=>({strategy:r.adapter,cases:r.cases.length,evidenceHits5:r.cases.filter(c=>c.knownEvidenceRanks.some(k=>k.evidenceRank!==null&&k.evidenceRank<=5)).length,sourceViolations:r.cases.reduce((n,c)=>n+c.sourceViolations.length,0),unavailableAnnotations:r.cases.reduce((n,c)=>n+c.unavailableAnnotations.length,0)}));
const directory=await mkdtemp('runtime/evaluations/paper-source-rescore-'),artifact={version:'paper-source-rescore-v1',createdAt:new Date().toISOString(),originalReport:{file:reportFile,sha256:digest(originalBytes)},suite:{file:suiteFile,sha256:digest(suiteBytes)},corpusSha256:digest(corpusBytes),parentSha256:digest(parentBytes),codeFiles,reusedRanking:true,externalModelCalls:0,independentAcceptance:false,reports,summary};
await writeFile(path.join(directory,'report.json'),JSON.stringify(artifact,null,2));
await writeFile(path.join(directory,'summary.md'),['# 保留排序的来源评分复核','','复用已保存的排序与原文，不重新调用模型；不作为独立质量验收，也不将复核耗时当成推理耗时。','','| 方案 | 已知原句 Top-5 | 来源违规 | 失效标注 |','| --- | --- | --- | --- |',...summary.map(s=>`| ${s.strategy} | ${s.evidenceHits5}/${s.cases} | ${s.sourceViolations} | ${s.unavailableAnnotations} |`),''].join('\n'));
console.log(JSON.stringify({directory,summary,externalModelCalls:0}));
