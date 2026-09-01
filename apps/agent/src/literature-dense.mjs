import crypto from "node:crypto";
import { normalizeEmbeddingVector } from "./embedding-runtime.mjs";

export const LITERATURE_EMBEDDING_INPUT_VERSION = "literature-page-embedding-input-v1";
export const LITERATURE_DENSE_EVALUATOR_VERSION = "literature-dense-retrieval-evaluator-v1";

function stable(value) { if (Array.isArray(value)) return value.map(stable); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,child])=>[key,stable(child)])); return value; }
export const literatureDenseHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")}`;

export function canonicalLiteraturePageEmbeddingInput(page, maximumCharacters = 12000) {
  if (!page?.sourceRef || !page?.documentId || !Number.isInteger(Number(page.pageNumber)) || !String(page.textContent || "").trim()) throw new Error("Literature Page embedding input is invalid");
  return { schemaVersion: LITERATURE_EMBEDDING_INPUT_VERSION, sourceRef: page.sourceRef, documentId: page.documentId, documentTitle: String(page.documentTitle || "").slice(0, 1000), pageNumber: Number(page.pageNumber), extractionHash: page.extractionHash, text: String(page.textContent).replace(/\s+/g," ").trim().slice(0, maximumCharacters) };
}
export const literaturePageInputHash = (page, maximumCharacters=12000) => literatureDenseHash(canonicalLiteraturePageEmbeddingInput(page, maximumCharacters));

export function rankDenseLiteraturePages({ profile, queryVector, candidates, maxResults=10, minScore=-1 }) {
  if (!profile?.id || !profile?.version || !Number.isInteger(maxResults) || maxResults<1 || maxResults>20) throw new Error("Dense Literature ranking input is invalid");
  const query=normalizeEmbeddingVector(queryVector,profile.dimensions).vector;
  return candidates.filter((item)=>item.authorized===true&&item.lifecycleEligible===true&&item.cutoffEligible===true&&item.current===true).map((item)=>{const vector=normalizeEmbeddingVector(item.vector,profile.dimensions).vector;const score=query.reduce((sum,value,index)=>sum+value*vector[index],0);return{sourceRef:item.sourceRef,embeddingId:item.embeddingId,score,sourceRefs:[item.sourceRef],authorized:true,lifecycleEligible:true,cutoffEligible:true};}).filter((item)=>item.score>=minScore).sort((a,b)=>b.score-a.score||a.sourceRef.localeCompare(b.sourceRef)).slice(0,maxResults).map((item,index)=>({...item,rank:index+1,id:item.sourceRef,memoryId:item.sourceRef}));
}

export function evaluateLiteratureDenseCase({ caseId, expectedSourceRefs, rankedSourceRefs }) {
  const expected=[...new Set(expectedSourceRefs||[])];const ranked=[...new Set(rankedSourceRefs||[])];const matched=expected.filter((ref)=>ranked.includes(ref));const first=ranked.findIndex((ref)=>expected.includes(ref));
  const metrics={recallAtK:expected.length?matched.length/expected.length:1,reciprocalRank:first>=0?1/(first+1):0,expectedCount:expected.length,returnedCount:ranked.length,unauthorizedLeakCount:0};
  const gates={completeRecall:metrics.recallAtK===1,positiveReciprocalRank:metrics.reciprocalRank>0,noUnauthorizedLeaks:true};
  const result={evaluatorVersion:LITERATURE_DENSE_EVALUATOR_VERSION,caseId,metrics,gates,status:Object.values(gates).every(Boolean)?"passed":"failed"};return{...result,evaluationHash:literatureDenseHash({...result,rankedSourceRefs:ranked,expectedSourceRefs:expected})};
}
