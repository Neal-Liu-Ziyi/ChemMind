import {useEffect,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {useTranslation} from './localization';
import './experimental-results.css';

type RecordRow={recordId:string;experimentId:string;yieldRaw:string;yieldPercent:number|null;yieldStatus:string;yieldMethod:string;duplicateStatus:string;sourceFile:string;sourceSheet:string;sourceRow:number;yieldCell:string;solvent:string;catalyst:string;ligand:string;temperature:string;time:string;productStatus:string;mappingNote:string;rawCells:string;molecules:{label:string;raw:string;smiles:string;svg:string|null}[]};
type Comparison={id:string;plate:string;count:number;min:number;max:number;best:string;substrates:string[];limitations:string[];records:RecordRow[]};
type Report={totalRows:number;includedRows:number;reviewRows:number;duplicateRows:number;structureRows:number;productStructureRows:number;plates:string[];comparisons:Comparison[];feedback:{groupId:string;summary:string;actions:string[]}[];excluded:{recordId:string;experimentId:string;reason:string;sourceSheet:string;sourceRow:number}[];limitations:string[]};
type Dataset={id:string;name:string;rows:number;provenance?:{kind:string}};
const uri=(svg:string)=>`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
async function request<T>(url:string,input?:unknown):Promise<T>{const r=await fetch(url,input===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const d=await r.json();if(!r.ok)throw new Error(d.error||'请求失败');return d;}

export function ExperimentalResultsPanel({projectId}:{projectId:string}){
 const {t}=useTranslation(),qc=useQueryClient(),base=`/api/mcp/projects/${encodeURIComponent(projectId)}`;
 const [id,setId]=useState(''),[plate,setPlate]=useState(''),[group,setGroup]=useState(''),[page,setPage]=useState(0),[view,setView]=useState('conditions');
 const [upload,setUpload]=useState<{filename:string;base64:string}|null>(null),[preview,setPreview]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const datasets=useQuery({queryKey:['mcp-experimental-datasets',projectId],queryFn:()=>request<{datasets:Dataset[]}>(`${base}/datasets`)});
 const available=datasets.data?.datasets.filter(d=>d.provenance?.kind==='experimental-results')||[];
 useEffect(()=>{if(!id&&available.length)setId(available[0].id);},[id,available]);
 const data=useQuery({queryKey:['experimental-report',projectId,id],queryFn:()=>request<{report:Report;heatmaps:Record<string,string>}>(`${base}/experiments/${id}`),enabled:!!id});
 const report=data.data?.report;
 useEffect(()=>{if(report){setGroup(report.comparisons[0]?.id||'');setPlate(report.comparisons[0]?.plate||report.plates[0]||'');setPage(0);}},[report]);
 const rows=useQuery({queryKey:['experimental-records',projectId,id,plate,page],queryFn:()=>request<{total:number;records:RecordRow[]}>(`${base}/experiments/${id}/records?plate=${encodeURIComponent(plate)}&page=${page}`),enabled:!!id&&view==='scope'});
 const selected=report?.comparisons.find(g=>g.id===group),feedback=report?.feedback.find(f=>f.groupId===group);
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const exportUrl=(format:string)=>`${base}/experiments/${id}/export?format=${format}&plate=${encodeURIComponent(plate)}&group=${encodeURIComponent(group)}`;
 return <div className="experimental-results">
  <section><h3>{t('Experimental results','实验结果')}</h3><p>{t('Import final laboratory summaries. Keep measured results separate from proposals.','导入最终实验汇总，保留原始行、产率单位和待核对标记。推荐方案不作为实测数据导入。')}</p>
   <label>{t('Final experimental workbook','上传最终实验汇总')}<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{const file=e.target.files?.[0];setUpload(null);setPreview(null);if(!file)return;void run(async()=>{if(file.size>10_000_000)throw new Error('文件超过 10 MB');const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));const u={filename:file.name,base64:btoa(str)};setUpload(u);const result=await request<{report:Report}>(`${base}/experiments/preview`,u);setPreview(result.report);});}}/></label>
   <small>{t('Supports the reviewed segmented azide and chloride summary templates. Changed headers are reported for review.','支持已核对的叠氮分段汇总和磺酰氯多 Sheet 汇总；表头变动会提示核对，不静默错列。')}</small>
   {preview&&<div className="experimental-preview"><p>{upload?.filename}：{preview.totalRows} 条原始记录，{preview.reviewRows} 条产率待核对，{preview.duplicateRows} 条编号待核对。</p><button disabled={busy} onClick={()=>void run(async()=>{const result=await request<{dataset:Dataset}>(`${base}/experiments/import`,upload);await qc.invalidateQueries({queryKey:['mcp-experimental-datasets',projectId]});setId(result.dataset.id);setUpload(null);setPreview(null);setNotice('已保存至当前项目，分析报告正在生成。重复上传同一文件不会新增记录。');})}>{t('Import and analyze','确认导入并分析')}</button></div>}
   <label>{t('Experimental dataset','实验数据集')}<select value={id} onChange={e=>{setId(e.target.value);setPage(0);}}><option value="">{t('Select dataset','选择数据集')}</option>{available.map(d=><option key={d.id} value={d.id}>{d.name} · {d.rows} 条</option>)}</select></label>
   <p role="status">{busy?'正在读取和核对实验表…':notice}</p><p role="alert">{error||(datasets.error as Error)?.message||(data.error as Error)?.message||(rows.error as Error)?.message}</p>
  </section>
  {data.isFetching&&<p role="status">正在读取分析结果…</p>}
  {report&&<>
   <div className="experimental-metrics">{[[report.totalRows,'原始记录'],[report.includedRows,'可纳入产率比较'],[report.reviewRows,'产率待核对'],[report.duplicateRows,'重复编号待核对']].map(([n,label])=><div key={label}><strong>{n}</strong><span>{label}</span></div>)}</div>
   <nav className="mcp-tabs" aria-label="实验结果视图">{[['conditions','条件比较'],['scope','结构与产率'],['review','待核对记录']].map(([v,label])=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{label}</button>)}</nav>
   {view==='conditions'&&<section aria-label="实验条件比较"><h3>同一底物组合的条件比较</h3><label>比较组<select value={group} onChange={e=>setGroup(e.target.value)}>{report.comparisons.map(g=><option value={g.id} key={g.id}>{g.plate} · {g.count} 组结果 · {g.min}–{g.max}%</option>)}</select></label>
    {selected?<><div className="experimental-heatmap"><img alt={`${selected.plate} 条件与产率热图`} src={uri(data.data!.heatmaps[group])}/></div><div className="mcp-actions"><a href={exportUrl('heatmap')}>下载可编辑 SVG</a></div>
     <p>颜色越深表示记录产率越高。“—”表示没有记录；同一格有多条记录时保留条数，不把它们默认当作重复实验平均。</p>
     <details><summary>查看固定底物与全部条件</summary><p>本组底物 SMILES：{selected.substrates.join(' + ')}</p><div className="mcp-table"><table><thead><tr><th>实验编号</th><th>溶剂</th><th>催化剂</th><th>配体</th><th>产率</th><th>来源</th></tr></thead><tbody>{selected.records.map(r=><tr key={r.recordId}><td>{r.experimentId}</td><td>{r.solvent||'未记录'}</td><td>{r.catalyst||'未记录'}</td><td>{r.ligand||'未记录'}</td><td>{r.yieldPercent}%</td><td>{r.sourceSheet} 第 {r.sourceRow} 行</td></tr>)}</tbody></table></div></details>
     <p className="experimental-note">{selected.limitations.join(' ')}</p>
     {feedback&&<div aria-label="实验结果反馈"><h3>下一轮研究建议</h3><p>{feedback.summary}</p><ul>{feedback.actions.map(a=><li key={a}>{a}</li>)}</ul><p>这些是根据已有实验提出的后续建议，尚未经过新实验验证。</p><Link className="button" to={`/workspace?projectId=${encodeURIComponent(projectId)}&experimentDataset=${encodeURIComponent(id)}&experimentGroup=${encodeURIComponent(group)}`}>带入研究对话</Link></div>}
    </>:<p>暂未找到底物结构明确、可组成比较组的多条记录。可先查看结构与产率，补齐底物信息。</p>}
   </section>}
   {view==='scope'&&<section aria-label="结构与产率"><h3>原表结构与实验产率</h3><p>底物图来自原表 SMILES。原表提供的产物结构单独标记“待确认”；质量数不会被转换成推测的产物图。</p><div className="mcp-actions"><label>实验批次<select value={plate} onChange={e=>{setPlate(e.target.value);setPage(0);}}>{report.plates.map(p=><option key={p}>{p}</option>)}</select></label><a href={exportUrl('scope')}>下载本批次结构图 SVG</a><a href={exportUrl('csv')}>下载本批次记录 CSV</a></div>
    {rows.isFetching&&<p role="status">正在绘制原表结构…</p>}
    <div className="experimental-cards">{rows.data?.records.map(r=><article key={r.recordId}><header><strong>{r.experimentId}</strong><b>{r.yieldPercent===null?`${r.yieldRaw}（待核对）`:`${r.yieldPercent}%`}</b></header><p>{r.yieldMethod==='NMR'?'NMR 产率':'原表产率，测定方式待确认'}{r.duplicateStatus?' · 编号重复待核对':''}</p><div className="experimental-molecules">{r.molecules.map((m,i)=><figure key={i}><figcaption>{m.label}</figcaption>{m.svg?<img src={uri(m.svg)} alt={`${r.experimentId} ${m.label}`}/>:<p>结构待核对</p>}<details><summary>结构文本</summary><code>{m.smiles||m.raw}</code></details></figure>)}</div>{r.productStatus==='needs-confirmation'&&<p>缺少明确的产物结构，暂不自动绘制产物。</p>}<details><summary>来源与原始记录</summary><p>{r.sourceFile} / {r.sourceSheet} / 第 {r.sourceRow} 行 / 产率 {r.yieldCell}</p>{r.mappingNote&&<p>{r.mappingNote}</p>}<pre>{JSON.stringify(JSON.parse(r.rawCells),null,2)}</pre></details></article>)}</div>
    <div className="mcp-actions"><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>上一页</button><span>{page+1} / {Math.max(1,Math.ceil((rows.data?.total||0)/12))}</span><button disabled={(page+1)*12>=(rows.data?.total||0)} onClick={()=>setPage(p=>p+1)}>下一页</button></div>
   </section>}
   {view==='review'&&<section aria-label="待核对记录"><h3>待核对记录</h3><p>原始值全部保留。以下记录暂不参与默认产率比较；请在最终实验表中确认后重新上传新版本。</p><div className="mcp-table"><table><thead><tr><th>实验编号</th><th>原因</th><th>来源</th></tr></thead><tbody>{report.excluded.map(r=><tr key={r.recordId}><td>{r.experimentId}</td><td>{r.reason}</td><td>{r.sourceSheet} 第 {r.sourceRow} 行</td></tr>)}</tbody></table></div>{!report.excluded.length&&<p>没有产率或编号被排除的记录。产物归属与其他缺失条件仍需按原始记录核对。</p>}</section>}
   <p className="experimental-note">{report.limitations.join(' ')}</p>
  </>}
 </div>;
}
