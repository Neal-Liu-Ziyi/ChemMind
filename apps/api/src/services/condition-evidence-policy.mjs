import {localQueryTerms,classifyResearchChunk} from './literature-retrieval-policy.mjs';
import {conditionEvidenceScore,usefulSchemeExcerpt} from './scheme-generation-context.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';

// Search relevance is not experimental applicability. Never award a direct
// precedent label merely because identities occur together in a passage.
const generic=new Set('experimental experiment experiments procedure procedures condition conditions information general synthesis reaction reactions functionalization photoredox photocatalysis catalysis catalyzed radical polar crossover component three two three-component two-component four-component multicomponent visible light induced enabled supporting using'.split(' '));
const normalized=s=>String(s||'').toLowerCase().replace(/[-‐‑–—\s]+/g,' ');
export function conditionSourceAssessment(source,queries=[]){
 const text=source.text??source.retrieval_text??source.body??'',title=source.title||'',body=normalized(title+' '+text),q=normalized(queries.join(' '));
 const terms=localQueryTerms(queries).filter(t=>!generic.has(t)&&!/^\d+$/.test(t));
 const matches=terms.filter(t=>body.includes(normalized(t).replace(/s$/,'')));
 const mismatches=[];
 if(/sulfonyl azide|sulphonyl azide|benzenesulfonyl azide/.test(q)&&!/azid/.test(body)&&/sulfinat|sulfonyl chloride|sulphonyl chloride/.test(body))mismatches.push('原文硫源为亚磺酸盐或磺酰氯，未证实适用于磺酰叠氮');
 if(/styrene|alkene|olefin/.test(q)&&/alkyne|acetylene/.test(body)&&!/styrene|alkene|olefin/.test(body))mismatches.push('原文使用炔烃，不能直接当作烯烃反应条件');
 return {score:terms.length?matches.length/terms.length:0,matchedTerms:matches,applicability:mismatches.length?'analogy-only':'unverified',limitations:mismatches};
}

export function usableConditionSource(source){
 const text=String(source.text??source.retrieval_text??source.body??'').trim();
 if(!usefulSchemeExcerpt(text))return false;
 if(classifyResearchChunk({retrieval_text:text,title:source.title,kind:source.kind==='full-text'?undefined:source.kind,source_objects:source.source_objects}).role!=='research')return false;
 if(/^(?:\[?[a-z]\]?\s+)?(?:[A-Z]\.\s*|Dr\.|Prof\.)/.test(text)&&!/[a-z]{3,}\s+(?:was|were|is|are|affords?|reacts?|obtained|reported)\b/i.test(text)&&conditionEvidenceScore(text)===0)return false;
 if(/^(?:the )?supporting information is available|^(?:experimental procedures? and characterization|general procedures?, tables of reaction optimizations)/i.test(text))return false;
 // Citation lists sometimes contain method words and defeat the general body
 // classifier. They can lead to a paper, but are not that paper's procedure.
 if(/^\(\d+\)/.test(text)&&/(?:J\.\s*(?:Am\.|Org\.)|Chem\.\s*(?:Soc\.|Sci\.)|Angew\.|Tetrahedron|Org\.\s*Lett\.)/.test(text))return false;
 return true;
}

export function rankConditionSources(sources,queries=[]){
 const seen=new Set();
 return sources.filter(usableConditionSource).filter(s=>{const key=normalized(s.text??s.retrieval_text??s.body);if(seen.has(key))return false;seen.add(key);return true;})
  .map(s=>({...s,conditionRelevance:conditionSourceAssessment(s,queries)}))
  .sort((a,b)=>b.conditionRelevance.score-a.conditionRelevance.score||conditionEvidenceScore(b.text??b.retrieval_text??b.body)-conditionEvidenceScore(a.text??a.retrieval_text??a.body)||(a.hybridRank??Infinity)-(b.hybridRank??Infinity));
}

export function selectConditionChunks(rows,queries,{maxTokens=5000,maxChunks=10}={}){
 const selected=[],counts=new Map();let used=0;
 for(const row of rankConditionSources(rows,queries)){
  const cost=tokenSize(row.retrieval_text)+120;
  if(selected.length>=maxChunks)break;
  if((counts.get(row.document_id)||0)>=2||used+cost>maxTokens)continue;
  selected.push(row);used+=cost;counts.set(row.document_id,(counts.get(row.document_id)||0)+1);
 }
 return selected;
}
