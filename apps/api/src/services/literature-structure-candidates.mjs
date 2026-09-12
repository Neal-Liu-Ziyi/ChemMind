import {encodeMolecule,getChemistryToolkitInfo} from '@auto-r/chemistry';
import {parseStructureQuery} from './structure-query-policy.mjs';
import {pagesForSourceText} from './evidence-context-policy.mjs';
import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {molecularSourceContext,MOLECULAR_CONTEXT_VERSION} from './molecular-source-context.mjs';
export const LITERATURE_STRUCTURE_VERSION='literal-literature-structures-v3';
export async function literatureStructureProfile(){const toolkit=await getChemistryToolkitInfo();return {...toolkit,version:LITERATURE_STRUCTURE_VERSION,contextVersion:MOLECULAR_CONTEXT_VERSION,hash:scientificGraphHash([LITERATURE_STRUCTURE_VERSION,MOLECULAR_CONTEXT_VERSION,toolkit])};}
export async function extractLiteratureStructures(card,structure,{profile,encode=encodeMolecule,signal}={}){
 profile||=await literatureStructureProfile();const candidates=[],seen=new Set(),issues=[];let omitted=0;
 const add=(e,raw,quote,start,pages,cellId=null)=>{const key=scientificGraphHash([e.chunkId,start,raw,cellId]);if(seen.has(key))return;seen.add(key);if(candidates.length>=200){omitted++;return;}if(!raw||raw.length>2000||!quote||!pages.length||!e.text.includes(quote)){issues.push({chunkId:e.chunkId,reason:'incomplete-structure-source'});return;}candidates.push({id:`LSTRUCT-${scientificGraphHash([card.setId,key]).slice(7,31)}`,rawSmiles:raw,source:{documentId:card.documentId,setId:card.setId,extractionId:card.extractionId,chunkId:e.chunkId,quote,startUtf16:start,pages,cellId},origin:'literal-source',experimentalRole:'unresolved',reviewStatus:'unreviewed'});};
 for(const e of card.excerpts){
  if(e.section?.some(s=>/references|bibliography/i.test(s)))continue;
  for(const match of e.text.matchAll(/\bSMILES\s*[:=：]\s*(?:`[^`\r\n]+`|"[^"\r\n]+"|'[^'\r\n]+'|[^\s，。！？]+)/gi)){
   try{const p=parseStructureQuery(match[0]);if(p?.type==='smiles')add(e,p.value,match[0],match.index,pagesForSourceText(e,match[0]));}catch{issues.push({chunkId:e.chunkId,reason:'ambiguous-smiles-label'});}
  }
  if(e.kind==='table'){
   const headers=[...(e.contextMembers||[]),...(e.members||[])].filter(m=>/^SMILES$/i.test(String(m.exactText||'').trim())&&m.cellId&&Number.isInteger(m.column)&&Number.isInteger(m.row));
   for(const m of e.members||[]){if(!m.cellId||!Number.isInteger(m.row)||!headers.some(h=>h.blockId===m.blockId&&h.column===m.column&&h.row<m.row))continue;const raw=String(m.exactText||'').trim(),start=e.text.indexOf(m.exactText),unique=e.text.indexOf(m.exactText,start+String(m.exactText).length)<0;add(e,raw,m.exactText,unique?start:null,[...new Set((m.locators||[]).map(l=>l.pageNumber).filter(p=>Number.isInteger(p)&&p>0))],m.cellId);}
  }
 }
 const entries=[];for(const c of candidates){signal?.throwIfAborted();const encoded=c.rawSmiles.includes('*')||c.rawSmiles.includes('>')?{status:'invalid',errorCode:'NONCONCRETE_MOLECULE'}:await encode(c.rawSmiles);entries.push({...c,status:encoded.status==='validated'?'parsed':'invalid',canonicalSmiles:encoded.status==='validated'?encoded.canonicalSmiles:null,morganFingerprint:encoded.status==='validated'?encoded.morganFingerprint:null,errorCode:encoded.errorCode||null,validationScope:'SMILES syntax only; source identity and experiment assignment are unreviewed'});}
 const imageRegions=[];
 for(const block of structure?.blocks||[]){if(!['figure','scheme'].includes(block.kind)||!block.content.assets?.length)continue;const captions=(structure.links||[]).filter(l=>l.relation==='caption_of'&&(l.toBlockId||l.to_block_id)===block.id).map(l=>structure.blocks.find(b=>b.id===(l.fromBlockId||l.from_block_id))?.content.text||'').filter(Boolean),text=captions.join(' ');
  if(!/\b(scheme|chemical structures?|molecular structures?|reaction mechanism|reaction pathway)\b|反应式|化学结构|分子结构/i.test(text))continue;
  for(const a of block.content.assets)imageRegions.push({id:`LIMAGE-${scientificGraphHash([card.extractionId,block.id,a.sha256]).slice(7,31)}`,blockId:block.id,filename:a.filename,assetHash:a.sha256,pages:[...new Set(block.locators.map(l=>l.pageNumber))],caption:text,sourceContext:molecularSourceContext(card,structure,block.id),status:'recognition-required',smiles:null});
 }
 return {version:LITERATURE_STRUCTURE_VERSION,profile,entries,imageRegions,issues,omitted,scope:'Literal SMILES only; chemical figure candidates await image recognition. No experiment or product-role inference.'};
}
