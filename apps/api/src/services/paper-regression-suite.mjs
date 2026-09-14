import {validateEvaluationSuite,evaluationHash,annotationMatchesExcerpt} from './paper-evaluation-suite.mjs';
import {corpusFingerprint} from './paper-retrieval-evaluation.mjs';
export function freezeKnownPaperRegression(previous,cards,{createdAt=new Date().toISOString(),evaluationPlan=null}={}){
 validateEvaluationSuite(previous);
 const cases=previous.cases.map(original=>{
  const copy=structuredClone(original),seen=new Set();delete copy.reviewer;delete copy.reviewedAt;
  if(!copy.annotations.length)throw new Error(`No reference annotation for ${copy.id}`);
  const annotations=copy.annotations.map(a=>{
   const matches=cards.filter(c=>a.documentId?c.documentId===a.documentId:c.title===a.title),card=matches[0];
   if(matches.length!==1||seen.has(card.documentId)||!card.excerpts.some(e=>annotationMatchesExcerpt(e,a)))throw new Error(`Reference cannot be rebound in ${copy.id}`);
   seen.add(card.documentId);return {...a,documentId:card.documentId,title:card.title,verification:'Current exact excerpt/page rechecked; relevance remains proposed, not independently reviewed'};
  });
  return {...copy,annotations,split:'development',exposure:'development-used',reviewStatus:'proposed',judgmentCoverage:'partial'};
 });
 const payload={version:'paper-known-regression-v1',createdAt,corpusFingerprint:corpusFingerprint(cards),regressionParent:{suiteHash:evaluationHash(previous),corpusFingerprint:previous.corpusFingerprint||null,snapshotHash:previous.regressionSnapshot?.hash||previous.evaluationSnapshot?.hash||previous.seal?.hash||null},evaluationPlan,cases,scope:'Previously exposed questions rebound to current source locations for regression; not a fresh independent holdout or full-corpus judgment set.'};
 const result={...payload,regressionSnapshot:{version:'known-regression-freeze-v1',hash:evaluationHash(payload)}};validateEvaluationSuite(result);return result;
}
