import {scientificGraphHash} from './scientific-graph-policy.mjs';

export const MOLECULAR_CONTEXT_VERSION='molecular-source-context-v1';
const from=l=>l.fromBlockId||l.from_block_id,to=l=>l.toBlockId||l.to_block_id;
const pages=b=>[...new Set((b.locators||[]).map(l=>l.pageNumber).filter(n=>Number.isInteger(n)&&n>0))];
function captionKind(text){
 if(/\bmechanism\b|机理/i.test(text))return 'mechanism';
 if(/\b(?:proposed|suggested|hypothetical|possible)\b|提出的|可能的/i.test(text))return 'proposed';
 if(/\b(?:preparation|synthesis)\b.*\bcatalyst\b|催化剂.*制备/i.test(text))return 'catalyst-preparation';
 if(/\b(?:not|never)\s+(?:\w+\s+){0,2}(?:tested|studied|investigated)\b|未(?:曾)?(?:研究|测试)/i.test(text))return 'unspecified';
 if(/\b(?:tested|studied|investigated) in (?:this|the present) (?:work|study)\b|本文.*(?:研究|测试)/i.test(text))return 'study-reactions';
 return 'unspecified';
}

// A figure-number link connects source text to the whole figure. It never
// identifies individual detected molecules, arrow direction or reaction roles.
export function molecularSourceContext(card,structure,blockId){
 const blocks=new Map((structure?.blocks||[]).map(b=>[b.id,b])),links=structure?.links||[];
 const captions=links.filter(l=>l.relation==='caption_of'&&l.status==='resolved'&&to(l)===blockId).map(l=>blocks.get(from(l))).filter(b=>b?.content?.text&&pages(b).length).map(b=>({blockId:b.id,quote:b.content.text,pages:pages(b)}));
 const references=[],seen=new Set();let omitted=0;
 for(const link of links){
  if(link.relation!=='references'||link.status!=='resolved'||to(link)!==blockId)continue;
  const b=blocks.get(from(link)),text=b?.content?.text;
  if(!['paragraph','list_item'].includes(b?.kind)||typeof text!=='string'||!pages(b).length||b.sectionPath?.some(s=>/references|bibliography/i.test(s)))continue;
  const start=link.startUtf16,end=link.endUtf16;
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||text.slice(start,end)!==link.mention)continue;
  const key=`${b.id}:${start}`;if(seen.has(key))continue;seen.add(key);
  if(references.length>=6){omitted++;continue;}
  const quoteStart=text.length<=2000?0:Math.max(0,start-500),quoteEnd=Math.min(text.length,Math.max(end,quoteStart+2000));
  const source={blockId:b.id,mention:link.mention,panel:link.panel||null,quote:text.slice(quoteStart,quoteEnd),startUtf16:quoteStart,endUtf16:quoteEnd,mentionStartUtf16:start,mentionEndUtf16:end,pages:pages(b),truncated:quoteStart>0||quoteEnd<text.length};
  references.push(source);
 }
 const kinds=[...new Set(captions.map(c=>captionKind(c.quote)).filter(k=>k!=='unspecified'))];
 const context={version:MOLECULAR_CONTEXT_VERSION,documentId:card.documentId,setId:card.setId,extractionId:card.extractionId,blockId,kind:kinds.length===1?kinds[0]:kinds.length>1?'mixed':'unspecified',captions,references,omitted,scope:'Source descriptions of the whole figure only; no individual molecule identity, reactant/product assignment or same-experiment confirmation.'};
 return refreshMolecularExperimentLinks(card,context);
}

export function refreshMolecularExperimentLinks(card,context){
 if(!context)return null;
 const experiments=[];
 for(const entry of card.observations?.experiments||[]){
  if(entry.status!=='active')continue;
  for(const evidence of entry.evidenceUnits||[entry.evidence]){
   const excerpt=card.excerpts?.find(e=>e.chunkId===evidence?.chunkId);
   if(!excerpt||excerpt.text.slice(evidence.startUtf16,evidence.endUtf16)!==evidence.quote)continue;
   const matches=context.references.filter(ref=>(excerpt.segments||[]).some(segment=>{
    const m=segment.member;if(m?.blockId!==ref.blockId||!Number.isInteger(m.startUtf16)||!Number.isInteger(m.endUtf16))return false;
    if(ref.mentionStartUtf16<m.startUtf16||ref.mentionEndUtf16>m.endUtf16)return false;
    const a=segment.startUtf16+ref.mentionStartUtf16-m.startUtf16,b=segment.startUtf16+ref.mentionEndUtf16-m.startUtf16;
    return a>=evidence.startUtf16&&b<=evidence.endUtf16&&excerpt.text.slice(a,b)===ref.mention;
   }));
   if(matches.length&&!experiments.some(e=>e.entryId===entry.id))experiments.push({entryId:entry.id,sourceFingerprint:entry.sourceFingerprint,reviewVersion:entry.reviewVersion||0,origin:entry.origin,reviewStatus:entry.reviewStatus,evidence:{chunkId:evidence.chunkId,quote:evidence.quote,pages:evidence.pages},binding:'entry-explicitly-references-whole-figure'});
  }
 }
 const {hash,...base}=context,result={...base,experiments};return {...result,hash:scientificGraphHash(result)};
}
