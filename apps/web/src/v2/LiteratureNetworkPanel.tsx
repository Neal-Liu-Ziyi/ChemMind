import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useMutation} from '@tanstack/react-query';
import {useTranslation} from './localization';
import './literature-network.css';
import {InteractiveLiteratureNetwork,type InteractiveNetworkHandle} from './InteractiveLiteratureNetwork';
import {LiteratureNetworkInsights,type NetworkResult,type NetworkSelection} from './LiteratureNetworkInsights';

function download(content:string|Blob,name:string,mime:string) {
  const url=URL.createObjectURL(new Blob([content],{type:mime})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function LiteratureNetworkPanel({projectId}:{projectId:string}) {
  const {t}=useTranslation();
  const [scope,setScope]=useState('title-abstract'),[minimum,setMinimum]=useState(2),[maximum,setMaximum]=useState(40);
  const [fullscreen,setFullscreen]=useState(false),[selection,setSelection]=useState<NetworkSelection>(null),[highlight,setHighlight]=useState<string[]>([]),[savedSvg,setSavedSvg]=useState('');
  const [savedSnapshot,setSavedSnapshot]=useState('');
  const [searchQuery,setSearchQuery]=useState('');
  // A mutation clears its data while pending or failed. Keep the last successful
  // snapshot independently so regeneration never unmounts the modal or renderer.
  const [data,setData]=useState<NetworkResult>();
  const [pdfPending,setPdfPending]=useState(false),[pdfError,setPdfError]=useState('');
  const interactive=useRef<InteractiveNetworkHandle>(null),dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLButtonElement>(null);
  const mutation=useMutation({mutationKey:['literature-network',projectId],mutationFn:async()=>{
    const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/literature-network`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope,minDocuments:minimum,minCooccurrence:minimum,maxNodes:maximum})});
    const result=await response.json();if(!response.ok)throw new Error(result.error||t('Network generation failed','生成失败'));return result as NetworkResult;
  },onSuccess:result=>{setData(result);setSelection(null);setHighlight([]);setSearchQuery('');setSavedSvg('');setSavedSnapshot('');}});
  const graph=data?.graph;
  const clearHighlights=()=>{setHighlight([]);setSelection(null);setSearchQuery('');interactive.current?.clearSelection();};
  const downloadPdf=async()=>{
    if(!data||pdfPending)return;
    const snapshot=interactive.current?.exportSvg()||savedSnapshot||data.svg;
    setPdfPending(true);setPdfError('');
    try{const {createNetworkPdf}=await import('./network-pdf');download(await createNetworkPdf(snapshot),'literature-network.pdf','application/pdf');}
    catch{setPdfError(t('PDF export failed. Please retry; editable SVG remains available.','PDF 导出失败，请重试；仍可下载可编辑 SVG。'));}
    finally{setPdfPending(false);}
  };
  const close=()=>{setSavedSvg(interactive.current?.exportLayout()||savedSvg||data?.svg||'');setSavedSnapshot(interactive.current?.exportSvg()||savedSnapshot||data?.svg||'');setFullscreen(false);};
  useLayoutEffect(()=>{
    if(!fullscreen)return;
    const element=dialog.current,previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';element?.showModal();
    return()=>{element?.close();document.body.style.overflow=overflow;previous?.focus({preventScroll:true});};
  },[fullscreen]);
  useEffect(()=>{mutation.reset();setData(undefined);setFullscreen(false);setSavedSvg('');setSavedSnapshot('');setSelection(null);setHighlight([]);setSearchQuery('');},[projectId]);
  const controls=<div className="literature-network-controls">
    <label>{t('Text scope','文本范围')}<select aria-label={t('Text scope','文本范围')} value={scope} onChange={e=>setScope(e.target.value)}><option value="title-abstract">{t('Title and abstract','标题与摘要')}</option><option value="body">{t('Title and parsed body','标题与解析正文')}</option></select></label>
    <label>{t('Minimum documents / co-occurrences','最少文献数／共现次数')}<select aria-label={t('Minimum documents / co-occurrences','最少文献数／共现次数')} value={minimum} onChange={e=>setMinimum(Number(e.target.value))}>{[1,2,3,5,10].map(v=><option key={v}>{v}</option>)}</select></label>
    <label>{t('Maximum terms','最多展示术语')}<select aria-label={t('Maximum terms','最多展示术语')} value={maximum} onChange={e=>setMaximum(Number(e.target.value))}>{[20,40,60,80].map(v=><option key={v}>{v}</option>)}</select></label>
    <button type="button" className="button button-primary" disabled={mutation.isPending} onClick={()=>mutation.mutate()}>{mutation.isPending?t('Analysing literature…','正在统计文献…'):t('Generate / refresh network','生成／更新网络图')}</button>
    {mutation.isPending&&data&&<p role="status">{t('Updating; the previous graph remains available.','正在更新，暂时保留上次图与来源，完成后自动替换。')}</p>}
    {mutation.error&&<p role="alert">{mutation.error.message}</p>}
  </div>;
  const counts=graph&&t(`${graph.coverage.uniqueDocuments} unique documents · ${graph.coverage.displayedNodes} terms · ${graph.coverage.displayedEdges}/${graph.coverage.totalEdges} links shown`,`${graph.coverage.uniqueDocuments} 篇去重文献 · ${graph.coverage.displayedNodes} 个术语 · 展示 ${graph.coverage.displayedEdges}/${graph.coverage.totalEdges} 条连线`);
  const stale=graph?.options&&(graph.options.scope!==scope||graph.options.minDocuments!==minimum||graph.options.maxNodes!==maximum);
  const downloads=data&&<div className="literature-network-controls network-downloads">
    <button type="button" className="button button-secondary" disabled={pdfPending||!graph?.nodes.length} onClick={()=>void downloadPdf()}>{pdfPending?t('Exporting PDF…','正在导出 PDF…'):t('Download PDF · graph only','下载 PDF · 仅网络图')}</button>
    <button type="button" className="button button-secondary" onClick={()=>download(interactive.current?.exportSvg()||savedSnapshot||data.svg,'literature-network.svg','image/svg+xml')}>{t('Editable SVG','下载可编辑 SVG')}</button>
    <button type="button" className="button button-secondary" onClick={()=>download(JSON.stringify(graph,null,2),'literature-network-audit.json','application/json')}>{t('Sources and methods (JSON)','下载来源与方法 JSON')}</button>
    <button type="button" className="button button-secondary" onClick={()=>download(data.nodesCsv,'literature-network-nodes.csv','text/csv;charset=utf-8')}>{t('Nodes CSV','节点 CSV')}</button>
    <button type="button" className="button button-secondary" onClick={()=>download(data.edgesCsv,'literature-network-edges.csv','text/csv;charset=utf-8')}>{t('Edges CSV','连线 CSV')}</button>
    {pdfError&&<p role="alert">{pdfError}</p>}
  </div>;
  return <details className="literature-network-panel"><summary>{t('Literature topic network · figure export','文献主题网络 · 论文图导出')}</summary>
    <p>{t('Current project only. Links indicate terms mentioned in the same paper, not proven reactions or citations.','仅统计当前项目。连线表示术语在同篇文献中出现，不代表化学反应关系或文献引用关系。')}</p>
    {!fullscreen&&controls}
    {data&&graph&&<>
      <div className="network-overview"><p>{counts}</p><p>{t(`Abstract coverage: ${graph.coverage.withAbstract}/${graph.coverage.uniqueDocuments}.`, `摘要覆盖：${graph.coverage.withAbstract}/${graph.coverage.uniqueDocuments} 篇。`)}{t('Open the full-screen viewer to explore themes and source papers.','进入全屏查看主题分组、文献依据和跨主题阅读线索。')}</p>
        <button type="button" ref={opener} className="button button-primary" onClick={()=>setFullscreen(true)}>{t('View graph · full screen','查看网络图 · 全屏')}</button>
      </div>
      {!fullscreen&&<>{stale&&<p className="literature-network-warning">{t('Options changed. Generate again to update the displayed snapshot.','参数已修改，请重新生成；当前概览与下载仍是上次结果。')}</p>}{downloads}</>}
      {fullscreen&&createPortal(<dialog ref={dialog} className="network-fullscreen" aria-label={t('Literature network full-screen viewer','文献网络全屏查看器')} onCancel={event=>{event.preventDefault();close();}}>
        <header className="network-fullscreen-header"><div><h2>{t('Literature topic network','文献主题网络')}</h2><p>{graph.projectName} · {counts}</p></div><button type="button" className="button button-secondary" autoFocus onClick={close}>{t('Exit full screen','退出全屏')} · Esc</button></header>
        <div className="network-fullscreen-options">{controls}{stale&&<p className="literature-network-warning">{t('Options changed. Generate again to apply them.','参数已修改，请重新生成后查看新结果。')}</p>}<details><summary>{t('Download figure and source data','下载图与来源数据')}</summary>{downloads}</details></div>
        <div className="network-fullscreen-body"><InteractiveLiteratureNetwork ref={interactive} svg={savedSvg||data.svg} communities={graph.nodes} onSelect={id=>setSelection({kind:'node',id})} onSelectEdge={(source,target)=>setSelection({kind:'edge',source,target})} highlightIds={highlight} onClearHighlights={clearHighlights}/><LiteratureNetworkInsights graph={graph} selection={selection} onSelect={setSelection} onHighlight={setHighlight} query={searchQuery} onQueryChange={setSearchQuery}/></div>
      </dialog>,document.body)}
    </>}
  </details>;
}
