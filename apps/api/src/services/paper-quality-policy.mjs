import {corpusFingerprint,evaluatePaperRetrieval} from './paper-retrieval-evaluation.mjs';
import {evaluationHash} from './paper-evaluation-suite.mjs';
export const PAPER_QUALITY_VERSION='paper-quality-check-v2';
export function paperQualityFingerprint(library,suite){return evaluationHash({policy:PAPER_QUALITY_VERSION,corpus:corpusFingerprint(library.cards),pending:[...library.pending].sort((a,b)=>a.documentId.localeCompare(b.documentId)),regressions:suite});}
export async function checkPaperQuality(library,suite){
 const issues=[],seen=new Set();let excerpts=0;
 for(const card of library.cards)if(!card.excerpts.length)issues.push({documentId:card.documentId,title:card.title,chunkId:null,reason:'no-readable-excerpts'});
 for(const card of library.cards)for(const excerpt of card.excerpts){
  excerpts++;
  if(!excerpt.chunkId||seen.has(excerpt.chunkId)||!excerpt.text?.trim()||!Array.isArray(excerpt.pages)||!excerpt.pages.length||excerpt.pages.some(p=>!Number.isInteger(p)||p<1))issues.push({documentId:card.documentId,title:card.title,chunkId:excerpt.chunkId||null,reason:'source-fields-incomplete-or-duplicated'});
  seen.add(excerpt.chunkId);
 }
 const cases=(suite?.cases||[]).filter(c=>c.split==='development'&&c.annotations.length&&c.annotations.every(a=>library.cards.some(d=>a.documentId?d.documentId===a.documentId:d.title===a.title)));
 const evaluation=cases.length?await evaluatePaperRetrieval({cards:library.cards,suite:{...suite,cases}}):null;
 const regressions=(evaluation?.cases||[]).map(c=>{
  const reference=cases.find(v=>v.id===c.id),expectedPositive=reference.annotations.some(a=>a.relevance==='relevant'),negativeCandidates=c.metrics[5].knownNegativeCandidates||0;
  const failed=c.unavailableAnnotations.length||c.sourceViolations.length||c.falseConfirmations.length||expectedPositive&&(c.metrics[5].knownPositiveRecall!==1||c.metrics[5].knownEvidenceRecall!==1)||negativeCandidates||c.relationMetrics?.relationFalse;
  return {id:c.id,label:reference.question,status:failed?'needs-attention':'passed',expectedPositive,negativeCandidates,unjudged:c.metrics[5].unjudged,unavailable:c.unavailableAnnotations.length,relationMetrics:c.relationMetrics};
 });
 const status=!library.cards.length&&!library.pending.length?'empty':issues.length||regressions.some(c=>c.status!=='passed')?'needs-attention':library.pending.length?'preparing':'checked';
 return {version:PAPER_QUALITY_VERSION,status,documentCount:library.cards.length+library.pending.length,readyDocuments:library.cards.length,pendingDocuments:library.pending,examinedExcerpts:excerpts,issues,regressions,unavailableRegressionCases:(suite?.cases?.length||0)-cases.length,externalModelCalls:0,modelTokens:0,overallRetrievalAccuracy:null,chemicalAccuracy:null,scope:'Automatic preparation/source-field checks and known development regressions only; no manual annotation is required to use the project.',limitations:['Source-field completeness does not prove correct extraction or chemical meaning.','Known regression cases do not establish whole-library recall or precision.','No held-out set or real-provider semantic acceptance is claimed.']};
}
