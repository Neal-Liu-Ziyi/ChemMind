import {validateEvaluationSuite,evaluationHash,annotationMatchesExcerpt,prepareEvaluationReviewDraft} from './paper-evaluation-suite.mjs';
import {corpusFingerprint} from './paper-retrieval-evaluation.mjs';
export function extendKnownPaperReferences(previous,addition){
 if(!addition||typeof addition.caseId!=='string'||!Array.isArray(addition.annotations)||!addition.annotations.length||addition.annotations.length>200)throw new Error('Invalid reference additions');
 const draft=prepareEvaluationReviewDraft(previous),target=draft.cases.find(c=>c.id===addition.caseId);if(!target)throw new Error('Unknown reference case');
 const ids=new Set(target.annotations.map(a=>a.documentId).filter(Boolean));
 for(const annotation of addition.annotations){
  if(typeof annotation.documentId!=='string'||!annotation.documentId||ids.has(annotation.documentId)||!['relevant','irrelevant'].includes(annotation.relevance)||!Number.isInteger(annotation.page)||annotation.page<1||typeof annotation.quote!=='string'||!annotation.quote.trim())throw new Error('Reference additions cannot replace an existing judgment or omit source fields');
  ids.add(annotation.documentId);target.annotations.push(structuredClone(annotation));
 }
 for(const c of draft.cases){c.split='development';c.exposure='development-used';c.reviewStatus='proposed';c.judgmentCoverage='partial';delete c.reviewer;delete c.reviewedAt;}
 return validateEvaluationSuite(draft);
}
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
