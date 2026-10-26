import {useEffect,useRef} from 'react';
import {useTranslation} from './localization';

export interface NetworkNode {id:string;label:string;aliases?:string[];documentFrequency:number;community:number;occurrences:Array<{corpusId:string;sources:Array<{documentId:string;sourceId:string;kind:string;pages:number[];normalizedExcerpt:string}>}>}
export interface NetworkEdge {source:string;target:string;documentCount:number;weight:number;documentIds:string[]}
interface NetworkDocument {id:string;title:string;doi:string;hasAbstract?:boolean}
export interface NetworkResult {svg:string;nodesCsv:string;edgesCsv:string;graph:{corpusHash:string;projectId:string;projectName?:string;generatedAt:string;options:{scope:string;minDocuments:number;minCooccurrence:number;maxNodes:number};warnings:string[];coverage:{linkedDocuments:number;parsedFiles:number;uniqueDocuments:number;duplicatesMerged:number;withAbstract:number;displayedNodes:number;totalEdges:number;displayedEdges:number;excludedDocuments:Array<{id:string;title:string}>};nodes:NetworkNode[];allEdges:NetworkEdge[];documents:NetworkDocument[];interpretation?:{density:number;originalBlockAbstracts:number;missingAbstractDocuments:NetworkDocument[];communities:Array<{id:number;label:string;termIds:string[];documentCount:number;documentIds:string[];representativeDocumentIds:string[];internalEdges:number}>}}}
export type NetworkSelection={kind:'node';id:string}|{kind:'edge';source:string;target:string}|null;

export function LiteratureNetworkInsights({graph,selection,onSelect,onHighlight,query,onQueryChange:setQuery}:{graph:NetworkResult['graph'];selection:NetworkSelection;onSelect:(s:NetworkSelection)=>void;onHighlight:(ids:string[])=>void;query:string;onQueryChange:(query:string)=>void}) {
  const {t}=useTranslation();const aside=useRef<HTMLElement>(null);
  useEffect(()=>{aside.current?.scrollTo({top:0});},[selection]);
  const node=selection?.kind==='node'?graph.nodes.find(n=>n.id===selection.id):undefined;
  const edge=selection?.kind==='edge'?graph.allEdges.find(e=>(e.source===selection.source&&e.target===selection.target)||(e.target===selection.source&&e.source===selection.target)):undefined;
  const label=(id:string)=>graph.nodes.find(n=>n.id===id)?.label||id;
  const matches=query.trim()?graph.nodes.filter(n=>[n.label,...n.aliases||[]].some(s=>s.toLowerCase().includes(query.trim().toLowerCase()))):[];
  const documentTitle=(id:string)=>{const doc=graph.documents.find(d=>d.id===id);return <><strong>{doc?.title||id}</strong>{doc?.doi&&<> · <a href={`https://doi.org/${encodeURIComponent(doc.doi)}`} target="_blank" rel="noreferrer">{t('Open paper','打开论文')} ↗</a></>}</>;};
  const evidence=(id:string,termId:string)=>graph.nodes.find(n=>n.id===termId)?.occurrences.find(o=>o.corpusId===id)?.sources.map((s,i)=><blockquote key={`${termId}-${i}`}><small>{label(termId)} · {s.kind==='title'?t('Title','标题'):s.kind==='abstract'?t('Abstract','摘要'):t('Body','正文')}{s.pages.length?` · p. ${s.pages.join(', ')}`:''}</small><p>{s.normalizedExcerpt}</p></blockquote>);
  return <aside ref={aside} className="network-insights" aria-label={t('Themes and literature evidence','主题与文献依据')}>
    <h3>{t('Read this network','读懂这张图')}</h3>
    <p>{t('Colours group terms with stronger co-occurrence. Click a node or curved link to inspect its source papers.','颜色将共现联系较强的术语归为一组。点击节点或曲线，查看对应文献与原文片段。')}</p>
    <label>{t('Research focus / find a term','研究关注词／查找术语')}<input type="search" value={query} placeholder={t('e.g. photoredox, alkenes','例如：光催化、烯烃')} onChange={e=>{setQuery(e.target.value);const q=e.target.value.trim().toLowerCase();onHighlight(q?graph.nodes.filter(n=>[n.label,...n.aliases||[]].some(s=>s.toLowerCase().includes(q))).map(n=>n.id):[]);}}/></label>
    {!!query&&<div className="network-term-matches">{matches.length?matches.map(n=><button type="button" key={n.id} onClick={()=>onSelect({kind:'node',id:n.id})}>{n.label} · {n.documentFrequency}</button>):<p>{t('No matching term in this snapshot. This does not establish a research gap.','当前图中没有匹配术语，不代表该方向是研究空白。')}</p>}</div>}
    {selection&&<section className="network-evidence" aria-live="polite">
      <button type="button" onClick={()=>onSelect(null)}>{t('Back to theme overview','返回主题概览')}</button>
      {node&&<><h3>{node.label}</h3><p>{t(`${node.documentFrequency} papers · Cluster ${node.community}`,`${node.documentFrequency} 篇文献 · Cluster ${node.community}`)}</p>
        <h4>{t('Related terms','相关术语')}</h4><div className="network-term-matches">{graph.allEdges.filter(e=>e.source===node.id||e.target===node.id).slice(0,8).map(e=><button key={`${e.source}-${e.target}`} type="button" onClick={()=>onSelect({kind:'edge',source:e.source,target:e.target})}>{label(e.source===node.id?e.target:e.source)} · {e.documentCount}</button>)}</div>
        <ol>{node.occurrences.map(o=><li key={o.corpusId}>{documentTitle(o.corpusId)}{evidence(o.corpusId,node.id)}</li>)}</ol></>}
      {edge&&<><h3>{label(edge.source)} ↔ {label(edge.target)}</h3><p>{t(`${edge.documentCount} shared papers · Ochiai ${edge.weight.toFixed(3)}`,`${edge.documentCount} 篇共同文献 · Ochiai ${edge.weight.toFixed(3)}`)}</p><p>{t('Both terms occur in each paper; they need not occur in the same paragraph or reaction.','以下每篇文献都包含这两个术语，但不一定在同一段落或同一个反应中。')}</p><ol>{edge.documentIds.map(id=><li key={id}>{documentTitle(id)}{evidence(id,edge.source)}{evidence(id,edge.target)}</li>)}</ol></>}
    </section>}
    {!selection&&<>
      <h4>{t('Theme overview','主题概览')}</h4><p>{t('Names use the three strongest-connected terms. Representative papers cover the most terms in that group; groups can share papers.','名称取组内连接强度最高的三个术语，不是专家定义的分类。代表文献按覆盖该组术语数量选取；各组文献可能重叠。')}</p>
      {graph.interpretation?.communities.map(c=><details className="network-community" key={c.id}><summary>Cluster {c.id} · {c.documentCount} {t('papers','篇')}<span>{c.label}</span></summary><p>{c.termIds.length} {t('terms','个术语')} · {c.internalEdges} {t('internal links','条组内关系')}</p><button type="button" onClick={()=>onHighlight(c.termIds)}>{t('Highlight this group','高亮此组')}</button><div className="network-term-matches">{c.termIds.map(id=><button type="button" key={id} onClick={()=>onSelect({kind:'node',id})}>{label(id)}</button>)}</div><h4>{t('Representative papers','代表文献')}</h4><ol>{c.representativeDocumentIds.map(id=><li key={id}>{documentTitle(id)}</li>)}</ol></details>)}
      <h4>{t('Cross-theme reading leads','跨主题阅读线索')}</h4><p>{t('Strongest observed links between groups, not predictions of new reactions.','按共现强度列出组间联系，用于进一步阅读，不是新反应预测。')}</p>
      <div className="network-term-matches">{graph.allEdges.filter(e=>graph.nodes.find(n=>n.id===e.source)?.community!==graph.nodes.find(n=>n.id===e.target)?.community).slice(0,5).map(e=><button type="button" key={`${e.source}-${e.target}`} onClick={()=>onSelect({kind:'edge',source:e.source,target:e.target})}>{label(e.source)} ↔ {label(e.target)} · {e.documentCount}</button>)}</div>
    </>}
    <details><summary>{t('Coverage and interpretation limits','数据覆盖与解读边界')}</summary><p>{graph.coverage.withAbstract}/{graph.coverage.uniqueDocuments} {t('papers have identified abstracts.','篇文献有已识别摘要。')}{t(' Missing abstracts use titles only.','其余仅使用标题。')}</p><p>{t('Node size is frequency in this project, not field-wide popularity. Missing links do not prove novelty. Only dictionary-matched terms are shown.','节点大小仅表示当前项目的文献频次，不代表全领域热度；缺少连线不证明新颖性。图中只包含词表识别到的术语。')}</p><p>{t('Network density','网络密度')}：{((graph.interpretation?.density||0)*100).toFixed(1)}%</p>{graph.warnings.map(w=><p key={w}>{w}</p>)}<h4>{t('Papers missing abstracts','待补齐摘要的文献')}</h4><ul>{graph.interpretation?.missingAbstractDocuments.map(d=><li key={d.id}>{documentTitle(d.id)}</li>)}</ul></details>
  </aside>;
}
