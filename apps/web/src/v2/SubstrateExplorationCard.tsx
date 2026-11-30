import {useState,useEffect} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTranslation} from './localization';
import './substrate-exploration.css';
import {ResearchSchemeCard,type ResearchScheme} from './ResearchSchemeCard';
import {RecommendationPanel} from './RecommendationPanel';
import {substrateCategoryLabel,substrateScaffoldLabel,substrateDiagnosticLabel} from './substrate-category-label';

interface Category {id:string;name:string;english:string}
interface Contract {goal:string;fixedComponents:string[];variableComponent:string;transformation:string;componentCount:number;categories:Category[];excludedCategories:string[];excludedElements:string[];constraints:string[];sourceScope:string;documentIds:string[]|null;targetPerCategory:number;repairRounds:number;output:string;missingEssentials:string[]}
interface Evidence {quote:string;relation:string;source:{title:string;url?:string;kind:string;pageNumber?:number;available?:boolean};verification:string}
export interface SubstrateCandidate {id:string;taskId:string;name:string;canonicalSmiles:string;svg:string|null;identityKey:string;categoryId:string;rationale:string;reactionSites:string[];uncertainty:string[];disposition:string;exclusionReasons:string[];evidence:Evidence[];verification:{structure:string;nameStructure:string;useEvidence:string;experiment:string};scaffold:{label:string;key:string}|null}
interface Task {id:string;category:Category;state:string;round:number;error?:string;result?:{summary?:string;stopReason?:string;coverage?:{status:string;uniqueMolecules:number;scaffoldGroups:number;diverseRepresentatives:number;gaps:string[]};queries?:string[];execution?:{local:string;online:string;acquisition?:Array<{title:string;status:string}>}}}
export interface SubstrateExploration {id:string;originJobId:string;schemeId?:string|null;successorId?:string|null;version:number;status:string;contract:Contract;tasks:Task[];candidates:SubstrateCandidate[];budget:{calls:number;tokens:number;maxCalls:number;maxTokens:number}}
async function request<T>(url:string,body?:unknown):Promise<T>{const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const data=await r.json();if(!r.ok)throw new Error(data.error||'Request failed');return data;}
export function SubstrateExplorationCard({projectId,runId,editable,onSelect,showScheme=true}:{projectId:string;runId:string;editable:boolean;onSelect:(candidate:SubstrateCandidate)=>void;showScheme?:boolean}){
 const {t,interfaceLanguage}=useTranslation();const categoryLabel=(category:Category|undefined)=>substrateCategoryLabel(category,interfaceLanguage);const diagnosticLabel=(text:string|undefined)=>substrateDiagnosticLabel(text,interfaceLanguage);const [currentId,setCurrentId]=useState(runId),[busy,setBusy]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState(''),[edit,setEdit]=useState<Contract|null>(null),[expanded,setExpanded]=useState(false);
 const url=`/api/projects/${encodeURIComponent(projectId)}/substrate-explorations/${encodeURIComponent(currentId)}`;
 const state=useQuery({queryKey:['substrate-exploration',projectId,currentId],queryFn:()=>request<SubstrateExploration>(url),refetchInterval:q=>['active','paused','awaiting-budget'].includes(q.state.data?.status||'active')?2000:15000});
 const run=state.data;
 const [schemeId,setSchemeId]=useState<string|null>(null);
 const createScheme=async(candidateId?:string)=>{if(!run)return;setBusy(true);setError('');try{const scheme=await request<ResearchScheme>(url+'/scheme',{requestKey:crypto.randomUUID(),expectedVersion:run.version,candidateId});setSchemeId(scheme.id);await state.refetch();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 useEffect(()=>{if(run?.successorId)setCurrentId(run.successorId);},[run?.successorId]);
 const control=async(action:string,categoryId?:string)=>{if(!run)return;setBusy(true);setError('');try{await request(url+'/control',{action,categoryId,expectedVersion:run.version});await state.refetch();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const revise=async()=>{if(!run||!edit)return;setBusy(true);setError('');try{const next=await request<SubstrateExploration>(url+'/revise',{expectedVersion:run.version,requestKey:crypto.randomUUID(),contract:edit,affectedCategories:[]});setCurrentId(next.id);setEdit(null);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const report=async()=>{setError('');try{const data=await request<{markdown:string}>(url+'/report');const blob=URL.createObjectURL(new Blob([data.markdown],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=blob;link.download=`substrates-v${run?.version}.md`;link.click();setTimeout(()=>URL.revokeObjectURL(blob),1000);}catch(e){setError((e as Error).message);}};
 const label=(status:string)=>({active:t('Exploring','探索中'),paused:t('Paused','已暂停'),'awaiting-budget':t('Allowance reached','达到额度'),superseded:t('Historical version','历史版本'),completed:t('Finished','已完成'),queued:t('Queued','等待探索'),running:t('Exploring','探索中'),insufficient:t('Gaps remain','仍有缺口'),failed:t('Tool failed','执行失败'),covered:t('Coverage target met','达到覆盖目标'),'tool-failure':t('Tool incomplete','工具未完成'),contrary:t('Contrary evidence','存在反对证据'),unexplored:t('Not explored','尚未探索')} as Record<string,string>)[status]||status;
 const executionLabel=(status?:string)=>status==='completed'?t('Completed','已完成'):status==='failed'?t('Failed','未完成'):t('Not requested','未请求');
 if(!run)return <section className="substrate-card"><p>{state.isError?t('Exploration could not load.','无法读取分类探索。'):t('Loading exploration…','读取分类探索…')}</p>{state.isError&&<button onClick={()=>void state.refetch()}>{t('Retry','重试')}</button>}</section>;
 const editableRun=editable&&run.status!=='superseded';
 const candidates=[...new Map(run.candidates.filter(c=>(!filter||c.categoryId===filter)&&c.disposition!=='excluded').map(c=>[c.id,c])).values()];
 const shown=expanded?candidates:candidates.slice(0,6),excluded=run.candidates.filter(c=>c.disposition==='excluded'&&(!filter||c.categoryId===filter));
 return <section className="substrate-card" aria-label={t('Substrate exploration','分类底物探索')}>
  <header><strong>{t('Substrate exploration','分类底物探索')} · v{run.version}</strong><span role="status">{label(run.status)}</span></header>
  <p className="substrate-goal">{run.contract.goal}</p>
  <p>{t('Fixed','固定')}：{run.contract.fixedComponents.join('；')||t('Not specified','未指定')}<br/>{t('Explore','探索')}：{run.contract.variableComponent}</p>
  <p className="substrate-note">{t('Class templates define search coverage. Structures and evidence remain provisional; no experiments have been performed.','类别模板仅定义探索范围；结构和证据仍待审阅，不代表已完成实验。')}</p>
  <div className="substrate-actions">
   {editableRun&&run.status==='active'&&<button disabled={busy} onClick={()=>void control('pause')}>{t('Pause','暂停')}</button>}
   {editableRun&&['paused','awaiting-budget'].includes(run.status)&&<button disabled={busy} onClick={()=>void control('resume')}>{run.status==='awaiting-budget'?t('Add allowance and continue','增加额度并继续'):t('Resume','继续')}</button>}
   {editableRun&&<button disabled={busy} onClick={()=>setEdit(structuredClone(run.contract))}>{t('Edit scope','调整范围')}</button>}
   <button onClick={()=>void report()}>{t('Export summary','导出阶段简报')}</button>
   {editableRun&&<button disabled={busy} onClick={()=>void createScheme()}>{t('Prepare research scheme','生成研究方案')}</button>}
  </div>
  {run.status==='awaiting-budget'&&<p>{t('Results are retained. Continuing adds up to 100,000 tokens and 20 model calls when needed.','成果已保留。继续时按需增加 100,000 tokens 或 20 次模型调用额度。')}</p>}
  {(error||state.isError)&&<p role="alert">{error||(state.error as Error)?.message}</p>}
  {edit&&<form className="substrate-editor" onSubmit={e=>{e.preventDefault();void revise();}}>
   <label>{t('Goal','目标')}<textarea value={edit.goal} onChange={e=>setEdit({...edit,goal:e.target.value})}/></label>
   <label>{t('Fixed components, one per line','固定组分，每行一个')}<textarea value={edit.fixedComponents.join('\n')} onChange={e=>setEdit({...edit,fixedComponents:e.target.value.split('\n').filter(Boolean)})}/></label>
   <label>{t('Variable component','探索组分')}<input value={edit.variableComponent} onChange={e=>setEdit({...edit,variableComponent:e.target.value})}/></label>
   <label>{t('Transformation','目标转化')}<input value={edit.transformation} onChange={e=>setEdit({...edit,transformation:e.target.value})}/></label>
   <label>{t('Constraints, one per line','约束，每行一条')}<textarea value={edit.constraints.join('\n')} onChange={e=>setEdit({...edit,constraints:e.target.value.split('\n').filter(Boolean)})}/></label>
   <label>{t('Categories: ID | label | English query label, one per line','类别：编号 | 显示名称 | 英文检索名称，每行一类')}<textarea rows={7} value={edit.categories.map(c=>`${c.id} | ${c.name} | ${c.english}`).join('\n')} onChange={e=>setEdit({...edit,categories:e.target.value.split('\n').map(line=>{const [id='',name='',english='']=line.split('|').map(s=>s.trim());return {id,name,english};})})}/></label>
   <label>{t('Candidates per class (target, not quota)','每类候选目标（不凑数）')}<input type="number" min={5} max={10} value={edit.targetPerCategory} onChange={e=>setEdit({...edit,targetPerCategory:Number(e.target.value)})}/></label>
   <label>{t('Automatic repair rounds','自动补查轮数')}<input type="number" min={0} max={4} value={edit.repairRounds} onChange={e=>setEdit({...edit,repairRounds:Number(e.target.value)})}/></label>
   <p>{t('Saving creates a new version and starts affected categories; unchanged findings are retained.','保存会创建新版本并执行受影响类别，保留未变化的成果。')}</p>
   <div className="substrate-actions"><button disabled={busy} type="submit">{t('Save and explore','保存并探索')}</button><button type="button" onClick={()=>setEdit(null)}>{t('Cancel','取消')}</button></div>
  </form>}
  {run.status==='completed'&&<RecommendationPanel key={`recommendation:${run.id}`} projectId={projectId} originId={run.id} kind="exploration" editable={editable}/>}
  <div className="substrate-categories">
   {run.tasks.map(task=><div key={task.id}><button className={filter===task.category.id?'selected':''} onClick={()=>{setFilter(filter===task.category.id?'':task.category.id);setExpanded(false);}}>{categoryLabel(task.category)} · {label(task.state)}</button><span>{task.result?.coverage?.uniqueMolecules||0} {t('molecules','个分子')} / {task.result?.coverage?.scaffoldGroups||0} {t('structure groups','组骨架')}</span>
    {task.error&&<p role="alert">{diagnosticLabel(task.error)}</p>}
    {task.result?.coverage&&<details><summary>{label(task.result.coverage.status)} · {t('Details','详情')}</summary><p>{task.result.summary}</p><ul>{task.result.coverage.gaps.map(g=><li key={g}>{diagnosticLabel(g)}</li>)}</ul><p>{t('Search queries','检索问题')}：{task.result.queries?.join('；')}</p><p>{t('Project / online retrieval','项目 / 在线检索')}：{executionLabel(task.result.execution?.local)} / {executionLabel(task.result.execution?.online)}</p></details>}
    {editableRun&&['failed','insufficient','completed'].includes(task.state)&&<button disabled={busy} onClick={()=>void control(task.state==='failed'?'retry':'continue',task.category.id)}>{task.state==='failed'?t('Retry this class','重试此类'):t('Find more in this class','补查此类')}</button>}
   </div>)}
  </div>
  <p>{filter?categoryLabel(run.tasks.find(t=>t.category.id===filter)?.category):t('All active categories','全部当前类别')} · {candidates.length} {t('unique candidates','个独立候选')}</p>
  <div className="substrate-molecules">{shown.map(c=><article key={c.id}>
   <h4>{c.name}</h4>{c.svg?<img alt={t(`2D structure of ${c.name}`,`${c.name} 的二维结构`)} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}`}/>:<p>{t('Structure unavailable','结构待核实')}</p>}
   <p>{c.rationale}</p><p className="substrate-note">{c.evidence.length?t('Quoted evidence; applicability unreviewed','已有原文引文，适用性待审阅'):t('Hypothesis only; no quoted evidence','仅为假设，尚无原文依据')}{c.verification.useEvidence==='contrary'&&t(' · Contrary evidence',' · 存在反对证据')}</p>
   {c.evidence.some(e=>e.source.available===false)&&<p role="status">{t('Some sources have changed or been removed. Their historical quotes are not current supporting evidence.','部分来源已更新或移除。历史引文不能作为当前支持证据，请重新补查。')}</p>}
   <button disabled={!editable} onClick={()=>onSelect(c)}>{t('Discuss this molecule','选中并继续提问')}</button>
   {editableRun&&<button disabled={busy} onClick={()=>void createScheme(c.id)}>{t('Design for this molecule','用此分子设计方案')}</button>}
   <details><summary>{t('Structure, evidence and uncertainty','结构、依据与未决问题')}</summary><code>{c.canonicalSmiles}</code><p>{t('Structure parsed','结构可解析')}；{c.verification.nameStructure==='known-name-match'?t('matches the local name dictionary','与本地名称词典匹配'):t('name/structure identity unverified','名称与结构对应未核实')}；{t('not experimentally tested','未经过实验验证')}。</p><p>{substrateScaffoldLabel(c.scaffold?.label,interfaceLanguage)}</p><p>{t('Proposed reaction sites','推测反应位点')}：{c.reactionSites.join('；')||t('Unspecified','未明确')}</p><ul>{c.uncertainty.map(u=><li key={u}>{u}</li>)}</ul>{c.evidence.map((e,i)=><blockquote key={i}><p>{e.quote}</p><a href={e.source.available!==false&&e.source.url&&/^(https?:\/\/|\/api\/)/.test(e.source.url)?e.source.url:undefined} target="_blank" rel="noreferrer">{e.source.title}{e.source.pageNumber?` · p.${e.source.pageNumber}`:''}</a><p>{e.source.available===false?t('Historical source, no longer current','历史来源，当前已失效'):e.source.kind==='full-text'?t('Original excerpt','原文片段'):e.source.kind==='abstract'?t('Abstract only','仅摘要'):t('Metadata only','仅元数据')} · {e.relation==='direct'?t('Proposed direct precedent','拟作直接先例'):e.relation==='contrary'?t('Contrary evidence','反对证据'):t('Analogy','类比')}</p></blockquote>)}</details>
  </article>)}</div>
  {candidates.length>6&&<button onClick={()=>setExpanded(!expanded)}>{expanded?t('Show representatives','收起完整清单'):t(`Show all ${candidates.length}`,`查看全部 ${candidates.length} 个候选`)}</button>}
  {!!excluded.length&&<details><summary>{t('Excluded / invalid candidates','已隔离 / 无效候选')} · {excluded.length}</summary>{excluded.map((c,i)=><p key={`${c.id}-${i}`}>{c.name}：{c.exclusionReasons.map(diagnosticLabel).join(t('; ','；'))}</p>)}</details>}
  <details><summary>{t('Scope and allowance','范围与额度')}</summary><p>{run.contract.output}</p><p>{run.contract.constraints.join('；')}</p><p>{t('Sources','资料')}：{run.contract.sourceScope==='online'?t('Project and authorized online search','项目资料及获准在线检索'):t('Scoped project papers','限定项目资料')}</p><p>{run.budget.calls}/{run.budget.maxCalls} {t('model calls','次模型调用')} · {run.budget.tokens.toLocaleString()}/{run.budget.maxTokens.toLocaleString()} tokens</p><p>{t('Unconfirmed calls retain their estimated allowance. Grouping uses labelled ring cores or acyclic graphs plus Morgan fingerprint similarity, not a reaction-success score.','未确认完成的调用保留估算额度。分组结合带原子与键标签的环骨架、无环图及 Morgan 指纹相似性，不是反应成功率评分。')}</p></details>
 {showScheme&&(schemeId||run.schemeId)&&<ResearchSchemeCard key={schemeId||run.schemeId} projectId={projectId} schemeId={(schemeId||run.schemeId)!} editable={editable}/>}
 </section>;
}
