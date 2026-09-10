import crypto from 'node:crypto';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const evaluationHash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const questionKey=q=>q.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]+/gu,'');
export function validateEvaluationSuite(suite){
 if(!suite||!Array.isArray(suite.cases)||!suite.cases.length)throw new Error('Evaluation suite requires cases');
 const ids=new Set(),groups=new Map(),questions=new Map();
 for(const c of suite.cases){
  if(typeof c.id!=='string'||!c.id||ids.has(c.id)||typeof c.question!=='string'||!c.question.trim()||!['pair','topic'].includes(c.mode)||!['development','held-out'].includes(c.split)||!Array.isArray(c.annotations))throw new Error('Invalid or duplicate evaluation case');
  ids.add(c.id);
  if(c.split==='held-out'&&(!c.groupId||typeof c.groupId!=='string'))throw new Error('Held-out cases require a query-family groupId');
  if(c.split==='held-out'&&c.exposure==='development-used')throw new Error('A development-used case cannot become held-out');
  for(const [map,key] of [[groups,c.groupId||c.id],[questions,questionKey(c.question)]]){const split=map.get(key);if(split&&split!==c.split)throw new Error('Evaluation split leakage: query family or question crosses development and held-out');map.set(key,c.split);}
  if(c.mode==='topic'&&(!Array.isArray(c.terms)||!c.terms.length||c.terms.some(t=>typeof t!=='string'||!t.trim())))throw new Error('Topic cases require fixed query terms');
 }
 if(suite.seal){const {seal,...payload}=suite;if(seal.hash!==evaluationHash(payload))throw new Error('Frozen evaluation suite changed after sealing');}
 return suite;
}
export function sealEvaluationSuite(suite){
 const {seal:oldSeal,...payload}=suite;
 validateEvaluationSuite(payload);
 if(!payload.corpusFingerprint||payload.cases.some(c=>c.reviewStatus!=='reviewed'||!String(c.reviewer||'').trim()||c.judgmentCoverage!=='complete'))throw new Error('Complete reviewed labels and corpus fingerprint are required before freezing');
 return {...payload,seal:{version:'paper-evaluation-seal-v1',hash:evaluationHash(payload)}};
}
export function retrievalCaseInput(c){return {id:c.id,question:c.question,mode:c.mode,...(c.mode==='topic'?{terms:[...c.terms]}:{})};}

export function assertReviewedCorpus(suite,cards,fingerprint){
 validateEvaluationSuite(suite);
 if(suite.corpusFingerprint!==fingerprint)throw new Error('Review corpus changed; regenerate and recheck annotations');
 for(const c of suite.cases){
  if(c.reviewStatus!=='reviewed'||!String(c.reviewer||'').trim()||c.judgmentCoverage!=='complete')throw new Error('Every case needs explicit reviewer sign-off');
  const seen=new Set();
  for(const a of c.annotations){const matches=cards.filter(d=>a.documentId?d.documentId===a.documentId:d.title===a.title);const d=matches[0];if(matches.length!==1||seen.has(d.documentId)||!['relevant','irrelevant'].includes(a.relevance)||!a.quote||!Number.isInteger(a.page)||!d.excerpts.some(e=>e.text.includes(a.quote)&&e.pages.includes(a.page)))throw new Error(`Invalid or stale annotation in ${c.id}`);seen.add(d.documentId);}
  if(seen.size!==cards.length)throw new Error(`Incomplete corpus judgments in ${c.id}`);
 }
}
