import {createHash} from 'node:crypto';
import {LITERATURE_VOCABULARY,LITERATURE_VOCABULARY_VERSION} from './literature-network-vocabulary.mjs';

export const NETWORK_VERSION = 'literature-cooccurrence-v2';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const order = (a,b) => a < b ? -1 : a > b ? 1 : 0;
export const normalizeTermText = text => String(text || '').normalize('NFKC').toLowerCase()
  .replace(/([a-z])-\s*\n\s*([a-z])/g,'$1$2').replace(/[‐‑‒–—−]/g,'-').replace(/\s+/g,' ').trim();
const esc = text => text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function networkOptions(input={}) {
  const result = {scope:input.scope ?? 'title-abstract',minDocuments:input.minDocuments ?? 2,minCooccurrence:input.minCooccurrence ?? 2,maxNodes:input.maxNodes ?? 40,maxEdges:input.maxEdges ?? 140};
  if(!['title-abstract','body'].includes(result.scope))throw new Error('请选择标题与摘要或正文范围。');
  for(const [key,min,max] of [['minDocuments',1,1000],['minCooccurrence',1,1000],['maxNodes',2,80],['maxEdges',1,500]]) {
    if(!Number.isInteger(result[key])||result[key]<min||result[key]>max)throw new Error(`Invalid network option: ${key}`);
  }
  return result;
}

// Recover explicit abstracts from ordered original blocks, including headings that
// retrieval intentionally excludes. Never substitute an unlabelled introduction.
export function recoverNetworkAbstract(document,blocks=[]) {
  const sources=[];let open=false,characters=0;
  const heading=/^(?:abstract|摘要|摘\s*要)\s*[:：.]?$/i;
  for(const block of blocks) {
    const text=String(block.content?.text||'').trim(),pages=[...new Set((block.locators||[]).map(l=>l.pageNumber).filter(Number.isInteger))];
    if(!text||/footnote|caption|table|reference|page_furniture/.test(block.kind))continue;
    if(pages.length&&Math.min(...pages)>3){open=false;continue;}
    const normalized=normalizeTermText(text),path=(block.section_path||[]).join(' ');
    if(/references|bibliography|参考文献/i.test(path)) {open=false;continue;}
    if(heading.test(normalized)){open=true;continue;}
    if(/^(?:\d+[.\s]*)?(?:introduction|keywords?|key words|background|references|摘要关键词|关键词|引言|绪论)\b/i.test(normalized)||/^(?:关键词|引言|绪论)/.test(normalized)){open=false;continue;}
    const explicit=/^(?:abstract\s*[:：.—-]|摘要\s*[:：])/i.test(normalized);
    if(/section|heading|header|title/.test(block.kind)&&!explicit){open=false;continue;}
    const inAbstract=(block.section_path||[]).some(p=>heading.test(p));
    if(!open&&!explicit&&!inAbstract)continue;
    const bounded=text.split(/\n\s*(?:(?:\d+[.\s]*)?Introduction\b|Key\s*words?\s*[:：]|引言|关键词)/i)[0].trim();
    if(characters+bounded.length>12000){open=false;continue;}
    characters+=bounded.length;
    sources.push({id:block.id,documentId:document.id,blockId:block.id,kind:'abstract',text:bounded,pages,abstractMethod:'explicit-original-block'});
    if(explicit)open=false;
  }
  return sources;
}

// Only current, eligible content segments; context copies and references do not add mentions.
export function networkDocument(document,chunks,scope,blocks=[]) {
  const sources=[{id:`${document.id}:title`,documentId:document.id,kind:'title',text:document.title,pages:[]}];
  let abstractOpen=false,referenceSection=false;
  const seen=new Set();
  for(const chunk of chunks) {
    if(!chunk.eligible)continue;
    const path=(chunk.section_path||[]).join(' ');
    if(/references|bibliography|参考文献/i.test(path))continue;
    if(/reference|bibliography|footnote|table|caption/i.test(chunk.kind))continue;
    for(const segment of chunk.segments||[]) {
      if(segment.role!=='content')continue;
      const member=segment.member||{},text=member.exactText||'',normalized=normalizeTermText(text);
      if(!normalized||seen.has(normalized))continue;
      seen.add(normalized);
      if(/^(?:\d+[. ]*)?(?:references|bibliography|参考文献)\s*[:.]?$/.test(normalized)) {referenceSection=true;continue;}
      if(referenceSection)continue;
      if(/heading|header|title/.test(chunk.kind)) {
        abstractOpen=/^(?:abstract|摘要)\s*[:.]?$/.test(normalized);
        continue;
      }
      const isAbstract=/^(abstract\b|摘要)/i.test(normalized)||/abstract|摘要/i.test(path)||abstractOpen;
      if(scope==='body'||isAbstract) sources.push({id:chunk.id,documentId:document.id,kind:isAbstract?'abstract':'body',text,pages:[...new Set((member.locators||[]).map(l=>l.pageNumber).filter(Number.isInteger))],blockId:member.blockId});
      // A standalone Abstract heading permits the following paragraph; no invented abstract fallback.
      abstractOpen=false;
    }
  }
  const recovered=recoverNetworkAbstract(document,blocks);
  // Original bounded blocks replace potentially incomplete chunk-level abstracts.
  const finalSources=recovered.length?[...sources.filter(s=>s.kind!=='abstract'),...recovered]:sources;
  return {...document,sources:finalSources,abstractRecovered:recovered.length>0,hasAbstract:finalSources.some(s=>s.kind==='abstract'),parsed:chunks.some(c=>c.eligible)};
}

function compileVocabulary(vocabulary) {
  if(!Array.isArray(vocabulary)||!vocabulary.length||vocabulary.length>2000)throw new Error('Invalid vocabulary');
  const ids=new Set(),aliases=new Map();
  return vocabulary.map(term=>{
    if(!term.id||!term.label||ids.has(term.id)||!Array.isArray(term.aliases))throw new Error('Invalid or duplicate term');
    ids.add(term.id);
    const normalized=[...new Set([term.label,...term.aliases].map(normalizeTermText).filter(Boolean))];
    for(const alias of normalized) {if(aliases.has(alias)&&aliases.get(alias)!==term.id)throw new Error(`Ambiguous alias: ${alias}`);aliases.set(alias,term.id);}
    return {...term,aliases:normalized,patterns:normalized.map(alias=>new RegExp(/[\u3400-\u9fff]/.test(alias)?esc(alias):`(?<![\\p{L}\\p{N}])${esc(alias)}(?![\\p{L}\\p{N}])`,'gu'))};
  });
}

function deduplicate(documents) {
  const parents=documents.map((_,i)=>i),keys=new Map(),root=i=>{while(parents[i]!==i)i=parents[i];return i;};
  documents.forEach((doc,i)=>{
    const doi=String(doc.doi||'').toLowerCase().trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//,'').replace(/^doi:\s*/,'');
    for(const key of [doi?`doi:${doi}`:null,doc.sha256?`sha:${doc.sha256}`:null].filter(Boolean)) {
      if(keys.has(key))parents[root(i)]=root(keys.get(key));else keys.set(key,i);
    }
  });
  const groups=new Map();
  documents.forEach((doc,i)=>{const key=root(i);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(doc);});
  return [...groups.values()].map(group=>({id:group[0].id,title:group[0].title,doi:group.find(d=>d.doi)?.doi||'',documentIds:group.map(d=>d.id),hasAbstract:group.some(d=>d.hasAbstract),abstractRecovered:group.some(d=>d.abstractRecovered),sources:group.flatMap(d=>d.sources)}));
}

export function describeNetworkCommunities(nodes,edges) {
  const strength=new Map(nodes.map(n=>[n.id,0]));
  for(const edge of edges)for(const id of [edge.source,edge.target])strength.set(id,strength.get(id)+edge.weight);
  return [...new Set(nodes.map(n=>n.community))].sort((a,b)=>a-b).map(id=>{
    const members=nodes.filter(n=>n.community===id).sort((a,b)=>strength.get(b.id)-strength.get(a.id)||b.documentFrequency-a.documentFrequency||order(a.id,b.id));
    const counts=new Map();for(const node of members)for(const occurrence of node.occurrences)counts.set(occurrence.corpusId,(counts.get(occurrence.corpusId)||0)+1);
    const documentIds=[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)||order(a,b));
    const ids=new Set(members.map(n=>n.id));
    return {id,label:members.slice(0,3).map(n=>n.label).join(' · '),labelMethod:'top terms by weighted degree, then document frequency; descriptive, not expert-assigned',termIds:[...ids],documentCount:documentIds.length,documentIds,representativeDocumentIds:documentIds.slice(0,3),internalEdges:edges.filter(e=>ids.has(e.source)&&ids.has(e.target)).length};
  });
}

// Greedy weighted modularity, gamma=1, on the full thresholded graph before display edge pruning.
export function clusterNetwork(nodes,edges) {
  const degree=new Map(nodes.map(n=>[n.id,0])),total=edges.reduce((s,e)=>s+e.weight,0);
  const groups=nodes.map(n=>new Set([n.id]));
  for(const e of edges){degree.set(e.source,degree.get(e.source)+e.weight);degree.set(e.target,degree.get(e.target)+e.weight);}
  while(total>0) {
    const memberships=new Map();groups.forEach((g,i)=>g.forEach(id=>memberships.set(id,i)));
    const between=new Map(),volumes=groups.map(g=>[...g].reduce((sum,id)=>sum+degree.get(id),0));
    for(const e of edges){let a=memberships.get(e.source),b=memberships.get(e.target);if(a===b)continue;if(a>b)[a,b]=[b,a];const k=`${a}:${b}`;between.set(k,(between.get(k)||0)+e.weight);}
    let best=null,gain=1e-12;
    for(const [key,w] of between){const [a,b]=key.split(':').map(Number),delta=w/total-volumes[a]*volumes[b]/(2*total*total);if(delta>gain){gain=delta;best=[a,b];}}
    if(!best)break;
    const [a,b]=best;groups[b].forEach(id=>groups[a].add(id));groups.splice(b,1);
  }
  groups.sort((a,b)=>b.size-a.size||order([...a].sort()[0],[...b].sort()[0]));
  const membership=new Map();groups.forEach((g,i)=>g.forEach(id=>membership.set(id,i+1)));
  return nodes.map(node=>({...node,community:membership.get(node.id)}));
}

export function buildLiteratureNetwork(documents,input={},vocabulary=LITERATURE_VOCABULARY) {
  const options=networkOptions(input),terms=compileVocabulary(vocabulary);
  const sorted=[...documents].sort((a,b)=>order(a.id,b.id));
  const corpus=deduplicate(sorted.filter(d=>d.parsed)),occurrences=new Map();
  for(const doc of corpus) {
    const matches=new Map();
    for(const source of doc.sources) {
      const text=normalizeTermText(source.text),spans=[];
      for(const term of terms)for(const regex of term.patterns)for(const match of text.matchAll(regex))spans.push({term,index:match.index,end:match.index+match[0].length});
      // Longest phrase wins for the same mention; general terms still count elsewhere in the document.
      spans.sort((a,b)=>(b.end-b.index)-(a.end-a.index)||a.index-b.index||order(a.term.id,b.term.id));
      const occupied=[];
      for(const hit of spans) {
        if(occupied.some(s=>hit.index<s.end&&hit.end>s.index))continue;
        occupied.push(hit);
        if(!matches.has(hit.term.id))matches.set(hit.term.id,[]);
        const provenance=matches.get(hit.term.id);
        if(provenance.length<3&&!provenance.some(p=>p.sourceId===source.id&&p.blockId===source.blockId))provenance.push({documentId:source.documentId,sourceId:source.id,blockId:source.blockId,kind:source.kind,pages:source.pages,normalizedExcerpt:text.slice(Math.max(0,hit.index-90),hit.end+140)});
      }
    }
    for(const [id,sources] of matches){if(!occurrences.has(id))occurrences.set(id,[]);occurrences.get(id).push({corpusId:doc.id,sources});}
  }
  const eligible=terms.filter(t=>(occurrences.get(t.id)?.length||0)>=options.minDocuments)
    .map(({id,label,aliases})=>({id,label,aliases,documentFrequency:occurrences.get(id).length,occurrences:occurrences.get(id)}))
    .sort((a,b)=>b.documentFrequency-a.documentFrequency||order(a.id,b.id));
  let nodes=eligible.slice(0,options.maxNodes),allEdges=[];
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++) {
    const a=nodes[i],b=nodes[j],ids=new Set(a.occurrences.map(o=>o.corpusId)),documents=b.occurrences.map(o=>o.corpusId).filter(id=>ids.has(id));
    if(documents.length>=options.minCooccurrence)allEdges.push({source:a.id,target:b.id,documentCount:documents.length,weight:documents.length/Math.sqrt(a.documentFrequency*b.documentFrequency),documentIds:documents});
  }
  allEdges.sort((a,b)=>b.weight-a.weight||b.documentCount-a.documentCount||order(a.source,b.source)||order(a.target,b.target));
  nodes=clusterNetwork(nodes,allEdges);
  const edges=allEdges.slice(0,options.maxEdges);
  const warnings=[];
  if(corpus.length<10)warnings.push('文献量较少，主题结构仅供探索，不代表领域全貌。');
  if(!edges.length)warnings.push('当前阈值下没有共现连线；可降低最少文献数或共现次数。');
  const titleOnly=corpus.filter(d=>!d.hasAbstract).length;
  if(options.scope==='title-abstract'&&titleOnly)warnings.push(`${titleOnly} 篇未识别出明确摘要，仅使用标题，没有将引言替作摘要。`);
  if(options.scope==='body')warnings.push('正文模式排除已识别的参考文献、表格和脚注；解析未标识的引用条目仍可能影响结果。');
  const density=nodes.length>1?2*allEdges.length/(nodes.length*(nodes.length-1)):0;
  if(density>0.8)warnings.push('共现网络接近全连接，主题区分度有限；建议优先使用标题与摘要，或提高共现阈值。');
  const manifest=sorted.map(d=>({id:d.id,sha256:d.sha256,doi:d.doi,title:d.title,parsed:d.parsed,extractionId:d.extractionId,setId:d.setId,textHash:hash(d.sources)}));
  return {version:NETWORK_VERSION,corpusHash:hash({manifest,options,vocabulary}),vocabularyVersion:LITERATURE_VOCABULARY_VERSION,vocabulary,options,
    method:{unit:'unique document (exact DOI or SHA256)',normalization:'Unicode NFKC, case, whitespace, hyphens; explicit alias dictionary; longest overlapping phrase',edge:'document-level cooccurrence',weight:'Ochiai: shared documents / sqrt(df_i * df_j)',clustering:'deterministic greedy weighted modularity, resolution=1; before edge display pruning',selection:'document frequency descending; term ID tie break',layout:'deterministic force-directed; distances are not calibrated scientific measurements',interpretation:'Lexical mentions, not citation links, reaction proof, or retrieval accuracy. Negated mentions also count.'},
    coverage:{linkedDocuments:sorted.length,parsedFiles:sorted.filter(d=>d.parsed).length,uniqueDocuments:corpus.length,duplicatesMerged:sorted.filter(d=>d.parsed).length-corpus.length,withAbstract:corpus.filter(d=>d.hasAbstract).length,excludedDocuments:sorted.filter(d=>!d.parsed).map(d=>({id:d.id,title:d.title,reason:'no-current-eligible-parsed-content'})),matchedTerms:occurrences.size,eligibleTerms:eligible.length,displayedNodes:nodes.length,totalEdges:allEdges.length,displayedEdges:edges.length},
    interpretation:{density,communities:describeNetworkCommunities(nodes,allEdges),missingAbstractDocuments:corpus.filter(d=>!d.hasAbstract).map(d=>({id:d.id,title:d.title,doi:d.doi})),originalBlockAbstracts:corpus.filter(d=>d.abstractRecovered).length},
    documents:corpus.map(({sources,...doc})=>doc),manifest,nodes,edges,allEdges,warnings};
}

const csvCell=value=>{const s=String(value??'');return `"${(/^[=+@\-\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')}"`;};
export function networkCsv(graph,kind) {
  const rows=kind==='nodes'?[['id','label','document_frequency','community','document_ids'],...graph.nodes.map(n=>[n.id,n.label,n.documentFrequency,n.community,n.occurrences.map(o=>o.corpusId).join(';')])]
    :[['source','target','cooccurring_documents','ochiai_weight','displayed','document_ids'],...graph.allEdges.map(e=>[e.source,e.target,e.documentCount,e.weight,graph.edges.some(d=>d.source===e.source&&d.target===e.target),e.documentIds.join(';')])];
  return '\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
