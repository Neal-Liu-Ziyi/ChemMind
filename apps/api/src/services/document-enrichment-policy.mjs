const publisher=/\b(elsevier|springer|wiley|sciencedirect|taylor\s*(?:&|and)\s*francis)\b|energy\s+conversion\s*(?:and|&)?\s*management|applied\s+catalysis|bioresource\s+technology/i;
export function linkFormulaDefinitions(latex,context){
  const compact=String(latex).replace(/\s+/g,'').replace(/\\[A-Za-z]+/g,command=>/^\\(?:eta|alpha|beta|gamma|delta|theta|lambda|mu|sigma|rho)$/.test(command)?command:'');
  const symbols=[...new Set((compact.match(/\\(?:eta|alpha|beta|gamma|delta|theta|lambda|mu|sigma|rho)|[A-Za-z](?:_\{[A-Za-z0-9]+\})?/g)||[]).map(s=>s.replace(/^\\/,'').replace(/_\{([^}]+)\}/,'_$1')))];
  const variableDefinitions=[];
  for(const item of context){
    for(const quote of item.text.split(/(?<=[.!?。])\s+/)){
      if(!/\b(where|denotes?|represents?|defined|is|are)\b|表示|定义|其中/i.test(quote))continue;
      const matched=symbols.filter(s=>new RegExp(`\\b${s.replaceAll('_','')}\\b`).test(quote.replace(/_\s*|\{([^}]+)\}/g,'$1')));
      if(matched.length)variableDefinitions.push({symbols:matched,quote,blockId:item.blockId,locators:item.locators,reviewStatus:'unreviewed'});
    }
  }
  return {variableDefinitions,unresolvedSymbols:symbols.filter(s=>!variableDefinitions.some(d=>d.symbols.includes(s))),variableDefinitionsStatus:'source-linked-unreviewed'};
}
export function classifyDocumentEnrichment(blocks,links=[],ocr={}){
  const metadata={authors:[],affiliations:[]},removed=[];
  const first=blocks.filter(b=>b.locators?.some(l=>l.pageNumber===1));
  const abstract=first.findIndex(b=>/^abstract\b/i.test(b.content?.text?.trim()||''));
  for(const [index,b] of first.entries()){
    const text=String(b.content?.text||'').trim();
    const entry={text,blockId:b.id,locators:b.locators,reviewStatus:'unreviewed'};
    if(index<Math.min(abstract<0?16:abstract,20)&&['paragraph','footnote','unclassified'].includes(b.kind)){
      if(/^(?:[a-z*†‡]\s*)?(department|school|faculty|institute|college|state key laboratory|laboratory|university)\b/i.test(text))metadata.affiliations.push(entry);
      else if(text.length<300&&(text.match(/\b[A-Z][a-z]+(?:[-'][A-Za-z]+)?\s+[A-Z][a-z]+\b/g)||[]).length>=2&&/[,;†‡⇑]/.test(text)&&!/[.!?]/.test(text)&&! /\b(catalyst|reaction|esterification|yield)\b/i.test(text))metadata.authors.push(entry);
    }
    if(b.kind!=='figure'||links.some(l=>l.to_block_id===b.id&&l.relation==='caption_of'||l.toBlockId===b.id&&l.relation==='caption_of'))continue;
    const recognised=[text,...(b.content.assets||[]).map(a=>ocr[a.filename]||'')].join(' ');
    if(publisher.test(recognised))removed.push({blockId:b.id,reason:'publisher-logo-or-journal-cover',recognisedText:recognised,locators:b.locators});
  }
  return {version:'document-enrichment-v1',metadata,removedBlocks:removed};
}

export function applyDocumentEnrichment(structure,enrichment){
  if(!enrichment)return structure;
  const excluded=new Set([...(enrichment.removed_blocks||[]).map(b=>b.blockId),...(enrichment.metadata?.authors||[]).map(b=>b.blockId),...(enrichment.metadata?.affiliations||[]).map(b=>b.blockId)]);
  const blocks=structure.blocks.filter(b=>!excluded.has(b.id));
  return {...structure,metadata:enrichment.metadata,removedBlocks:enrichment.removed_blocks,blocks,
    links:structure.links.filter(l=>!excluded.has(l.from_block_id)&&!excluded.has(l.to_block_id)),issues:(structure.issues||[]).filter(i=>!excluded.has(i.blockId)),
    summary:{...structure.summary,blocks:blocks.length,figures:blocks.filter(b=>['figure','scheme'].includes(b.kind)).length,filteredDecorations:enrichment.removed_blocks?.length||0}};
}
