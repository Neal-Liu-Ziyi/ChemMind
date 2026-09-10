import crypto from 'node:crypto';
import {localEntityPlan} from './chemical-entity-policy.mjs';
import {selectCardEvidence} from './paper-query-policy.mjs';
import {selectReactionEvidence,explicitReactionMatch} from './reaction-pair-policy.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';

export function corpusFingerprint(cards){return crypto.createHash('sha256').update(JSON.stringify([...cards].sort((a,b)=>a.documentId.localeCompare(b.documentId)).map(c=>({id:c.documentId,setId:c.setId,title:c.title,excerpts:c.excerpts.map(e=>({id:e.chunkId,text:e.text,pages:e.pages}))})))).digest('hex');}
export function baselinePaperRetrieval({cards,testCase}){
 if(testCase.mode==='pair'){const plan=localEntityPlan(testCase.question);if(!plan)throw new Error(`No offline entity plan for ${testCase.id}`);const selection=selectReactionEvidence(cards,plan);return {...selection,relations:selection.sources.map(s=>({documentId:s.documentId,status:explicitReactionMatch(s,plan)?.status||'needs-review'})),channels:['entity-alias']};}
 if(testCase.mode!=='topic'||!testCase.terms?.length)throw new Error(`Invalid offline retrieval case ${testCase.id}`);
 return {...selectCardEvidence(cards,testCase.terms,'topic'),relations:[],channels:['keyword']};
}
export async function evaluatePaperRetrieval({cards,suite,retrieve=baselinePaperRetrieval,adapter='current-keyword-entity',ks=[1,3,5,10]}){
 const fingerprint=corpusFingerprint(cards),results=[];
 for(const testCase of suite.cases){
  if(!testCase.id||!['development','held-out'].includes(testCase.split)||!Array.isArray(testCase.annotations))throw new Error('Invalid evaluation case');
  const annotated=new Map(),unavailable=[];
  for(const annotation of testCase.annotations){
   if(!['relevant','irrelevant'].includes(annotation.relevance))throw new Error('Invalid relevance label');
   const documents=cards.filter(c=>annotation.documentId?c.documentId===annotation.documentId:c.title===annotation.title);
   if(documents.length!==1){unavailable.push({title:annotation.title,reason:'source-missing-or-ambiguous'});continue;}
   const card=documents[0];
   if(!annotation.quote||!Number.isInteger(annotation.page)||!card.excerpts.some(e=>e.text.includes(annotation.quote)&&e.pages.includes(annotation.page))){unavailable.push({title:card.title,reason:'quote-or-page-changed'});continue;}
   if(annotated.has(card.documentId))throw new Error('Duplicate document judgment');
   annotated.set(card.documentId,annotation);
  }
  const reviewed=testCase.reviewStatus==='reviewed'&&!!testCase.reviewer;
  const complete=reviewed&&testCase.judgmentCoverage==='complete'&&suite.corpusFingerprint===fingerprint&&annotated.size===cards.length&&!unavailable.length;
  const start=performance.now(),retrieval=await retrieve({cards,testCase}),elapsedMs=performance.now()-start;
  const seen=new Set(),sources=(retrieval.sources||[]).filter(s=>{if(seen.has(s.documentId))return false;seen.add(s.documentId);return true;});
  const relevant=[...annotated].filter(([,a])=>a.relevance==='relevant'),metrics={};
  for(const k of ks){
   const top=sources.slice(0,k),judged=top.filter(s=>annotated.has(s.documentId)),positive=judged.filter(s=>annotated.get(s.documentId).relevance==='relevant');
   const quoteHits=positive.filter(s=>{const a=annotated.get(s.documentId);return (s.evidenceUnits||[s]).some(u=>u.text.includes(a.quote)&&u.pages.includes(a.page));});
   metrics[k]={returned:top.length,judged:judged.length,unjudged:top.length-judged.length,knownPositiveRecall:relevant.length?positive.length/relevant.length:null,knownEvidenceRecall:relevant.length?quoteHits.length/relevant.length:null,judgedPrecision:judged.length?positive.length/judged.length:null,recall:complete&&relevant.length?positive.length/relevant.length:null,precision:complete?positive.length/k:null};
  }
  const confirmed=(retrieval.relations||[]).filter(r=>r.status==='confirmed'),falseConfirmations=confirmed.filter(r=>annotated.get(r.documentId)?.relation==='not-confirmed').map(r=>r.documentId);
  const sourceViolations=sources.filter(s=>{const c=cards.find(c=>c.documentId===s.documentId&&c.setId===s.setId);return !c||(s.evidenceUnits||[s]).some(u=>!c.excerpts.some(e=>e.chunkId===(u.chunkId||s.chunkId)&&e.text.includes(u.text)&&u.pages.every(p=>e.pages.includes(p))));}).map(s=>s.documentId);
  results.push({id:testCase.id,split:testCase.split,reviewStatus:testCase.reviewStatus,completeJudgments:complete,unavailableAnnotations:unavailable,metrics,falseConfirmations,sourceViolations,returnedDocumentIds:sources.map(s=>s.documentId),channels:retrieval.channels||[],elapsedMs,estimatedContextTokens:retrieval.diagnostics?.selectedSourceTokens??tokenSize(sources)});
 }
 return {version:'paper-retrieval-evaluation-v1',adapter,corpusFingerprint:fingerprint,documentCount:cards.length,cases:results,externalModelCalls:0,modelTokens:0,scope:'Retrieval and source-location evaluation only; fixed topic query terms exclude query-translation quality.',heldOutAcceptanceEligible:results.some(r=>r.split==='held-out')&&results.filter(r=>r.split==='held-out').every(r=>r.completeJudgments),limitations:['Unreviewed/partial labels cannot establish full Recall@K or Precision@K.','Known-positive metrics exclude unavailable annotations; inspect their count.','PPT material is excluded. No chemical outcome accuracy is evaluated.']};
}
