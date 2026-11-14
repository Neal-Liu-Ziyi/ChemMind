import {useQuery} from '@tanstack/react-query';
import {useRef,useState} from 'react';
import {useTranslation} from './localization';
import {SelectedSubstrateList,type SelectedSubstrate} from './SelectedSubstrateList';
import {ResearchSchemeCard} from './ResearchSchemeCard';
import {RecommendationPanel} from './RecommendationPanel';
import {recommendationRequest, type ScoringTarget} from './recommendation-api';
import {ResearchBranchPanel,type ResearchBranch} from './ResearchBranchPanel';

type Molecule={name:string;smiles:string;canonicalSmiles:string|null;status:string};
type Assembly={id:string;schemeId?:string|null;createdAt:string;selectedCount:number;coveredCount:number;items:Array<{candidateId:string;name:string;rowCount:number;missing:string[]}>};
type Collection={scope?:'project'|'conversation';snapshotHash:string;suggestedIds?:string[];assemblies?:Assembly[];researchBranches?:ResearchBranch[];total:number;occurrenceCount:number;duplicateCount:number;records:Array<{id:string;reactants:Molecule[];product:Molecule;structureStatus:string;uncertainties:string[];origins:Array<{jobId:string;candidateId:string;basis:string;rationale:string;message:string}>}>;scoringCandidates:Array<{id:string;recordIds:string[];name:string;svg?:string;selectable?:boolean;products?:Array<{name:string}>;scoringTarget:ScoringTarget}>};
const conditionLabels:Record<string,string>={amount:'用量',equivalents:'当量',catalyst:'催化剂',additives:'添加剂',solvent:'溶剂',concentration:'浓度',light:'光照',temperature:'温度',time:'时间',atmosphere:'气氛',workup:'后处理',measurement:'检测方法',catalystEquivalents:'催化剂当量',ligand:'配体',ligandEquivalents:'配体当量',base:'碱',baseEquivalents:'碱当量',solventVolume:'溶剂体积',substrate1Equivalents:'第 1 个反应物当量',substrate2Equivalents:'第 2 个反应物当量',substrate3Equivalents:'第 3 个反应物当量'};
type AssemblyPreview={schemeId?:string|null;result:{assembly:Omit<Assembly,'id'|'createdAt'>;selectionLock?:{hash:string;issues:string[]};candidates:SelectedSubstrate[];products:Array<{candidateId:string;product:{name:string}}> ;screenings:Array<{id:string;label:string;candidateId:string;reactants:Molecule[];parameters:Record<string,{value:string;unit:string;basis:string;evidence?:{source?:{available?:boolean}}}>;prerequisites:string[]}>};sourceWarnings:string[]};
export function RecommendationCollectionPanel({projectId,anchorId,initialScope='conversation',purpose,editable=true}:{projectId:string;anchorId:string;initialScope?:'project'|'conversation';purpose?:'scheme-selection';editable?:boolean}){
 const {t}=useTranslation(),base=`/api/projects/${encodeURIComponent(projectId)}/recommendation-collections/${encodeURIComponent(anchorId)}`;
 const [generatedScheme,setGeneratedScheme]=useState('');
 const [scope,setScope]=useState(initialScope),[selecting,setSelecting]=useState(purpose==='scheme-selection'),[selection,setSelection]=useState<{hash:string;ids:string[]}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[assemblyId,setAssemblyId]=useState('');
 const submission=useRef<{hash:string;key:string}|null>(null);
 const query=useQuery({queryKey:['recommendation-collection',projectId,anchorId,scope],queryFn:()=>recommendationRequest<Collection>(`${base}?scope=${scope}`)}),data=query.data;
 const staleSelection=!!selection&&!!data&&selection.hash!==data.snapshotHash;
 const selected=staleSelection?[]:selection?.hash===data?.snapshotHash?selection?.ids||[]:purpose==='scheme-selection'?data?.suggestedIds||[]:[];
 const choose=(ids:string[])=>setSelection({hash:data!.snapshotHash,ids:[...new Set(ids)]});
 const targets=(data?.scoringCandidates||[]).filter(c=>c.scoringTarget?.status==='resolved'&&c.selectable!==false),groups=[...new Set(targets.map(c=>c.scoringTarget?.contextKey||'unresolved'))];
 const branches=data?.researchBranches||[];
 const bindContext=async(branchRecordId:string,targetRecordId:string)=>{await recommendationRequest(`${base}/context`,{scope,snapshotHash:data!.snapshotHash,branchRecordId,targetRecordId});await query.refetch();};
 const preview=useQuery({queryKey:['recommendation-assembly',projectId,assemblyId],queryFn:()=>recommendationRequest<AssemblyPreview>(`/api/projects/${encodeURIComponent(projectId)}/recommendation-assemblies/${encodeURIComponent(assemblyId)}`),enabled:!!assemblyId});
 const generate=async(id:string)=>{const result=await recommendationRequest<{schemeId:string}>(`/api/projects/${encodeURIComponent(projectId)}/recommendation-assemblies/${encodeURIComponent(id)}/generate`,{confirmationHash:preview.data?.result.selectionLock?.hash});setGeneratedScheme(result.schemeId);await query.refetch();};
 const continueSaved=async()=>{setBusy(true);setError('');try{await generate(assemblyId);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const schemeId=generatedScheme||preview.data?.schemeId||data?.assemblies?.find(a=>a.id===assemblyId)?.schemeId;
 const assemble=async()=>{if(!data)return;setBusy(true);setError('');try{
  const hash=JSON.stringify([scope,data.snapshotHash,selected]);if(submission.current?.hash!==hash)submission.current={hash,key:crypto.randomUUID()};
  const result=await recommendationRequest<Assembly>(`${base}/assemble`,{scope,snapshotHash:data.snapshotHash,selectedIds:selected,requestKey:submission.current.key});
  setGeneratedScheme('');setAssemblyId(result.id);await query.refetch();
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 return <section className="recommendation-panel" aria-label={t('Complete recommendation collection','完整推荐清单')}>
  <h4>{t('Complete recommendation collection','完整推荐清单')}</h4>
  <label>{t('Recommendation scope','推荐范围')}<select aria-label={t('Recommendation scope','推荐范围')} value={scope} onChange={e=>{setScope(e.target.value as typeof scope);setSelection(null);setAssemblyId('');setGeneratedScheme('');setError('');}}><option value="project">{t('All conversations in this project','当前项目全部历史对话')}</option><option value="conversation">{t('This conversation','仅当前对话')}</option></select></label>
  {query.isPending&&<p role="status">{t('Loading saved recommendations…','正在读取历次推荐…')}</p>}
  {query.error&&<p role="alert">{query.error.message}</p>}
  {data&&<>
   <p>{t(`${data.total} distinct proposals from ${data.occurrenceCount} saved records; ${data.duplicateCount} exact repeats merged.`,`截至此条消息共 ${data.total} 条不同推荐，来自 ${data.occurrenceCount} 条保存记录，合并 ${data.duplicateCount} 条完全重复记录。`)}</p>
   <p>{t(`${targets.length} identified substrate targets; ${branches.length} mechanism/control records retained separately.`,`${targets.length} 个已明确的底物评分对象；另有 ${branches.length} 条机理／对照记录单独保留。`)}</p>
   <p>{scope==='project'?t('All saved structured recommendations across this project’s conversations are included; never other projects.','覆盖当前项目内所有历史对话的已保存结构化推荐，不读取其他项目。'):t('Includes saved recommendations in this conversation.','覆盖当前对话已保存的结构化推荐。')}{t(' Prose-only suggestions without structured records are not included.',' 早期仅在文字中出现、没有结构化记录的建议不在此清单内。')}</p>
   <div className="scheme-actions"><a href={`${base}/export?format=csv&scope=${scope}`}>{t('Download full list (CSV / Excel)','下载完整清单（CSV，可用 Excel 打开）')}</a><a href={`${base}/export?format=json&scope=${scope}`}>{t('Download sources (JSON)','下载清单与完整来源（JSON）')}</a><button onClick={()=>setSelecting(!selecting)}>{t('Select substrates for an experiment plan','选择底物整理实验方案')}</button></div>
   {selecting&&<section aria-label={t('Select historical recommendations','选择历史推荐')}>
    <h4>{t('Choose the substrates to include','选择要整理的底物')}</h4>
    <p>{t('Save the selected substrate list first, review the fixed reactants, then generate conditions. The plan, scores, charts and Excel use this saved list.','先保存勾选的底物清单，核对固定组分后再生成条件。后续方案、评分图和 Excel 均沿用这份清单。')}</p>
    <div className="scheme-actions"><button disabled={busy} onClick={()=>choose(targets.map(c=>c.id))}>{t('Select all','全选')}</button><button disabled={busy} onClick={()=>choose([])}>{t('Clear selection','取消全选')}</button><span role="status">{t(`${selected.length}/${targets.length} selected`,`已选 ${selected.length}/${targets.length} 项`)}</span></div>
    {staleSelection&&<p role="alert">{t('Recommendations changed. Please confirm your selection again.','推荐清单已变化，请重新勾选确认。')}</p>}
    {groups.map((group,i)=>{const entries=targets.filter(c=>(c.scoringTarget?.contextKey||'unresolved')===group),background=entries[0].scoringTarget?.fixedReactants?.map(m=>m.name).join(' + ')||t('Roles need clarification','组分角色待明确');return <fieldset key={group}><legend>G{i+1} · {t('Fixed','固定')}：{background}</legend>
     <label><input type="checkbox" disabled={busy} checked={entries.every(c=>selected.includes(c.id))} onChange={e=>choose(e.target.checked?[...selected,...entries.map(c=>c.id)]:selected.filter(id=>!entries.some(c=>c.id===id)))}/>{t('Select this group','选择本组全部')}</label>
     {entries.map(c=><div key={c.id}><label><input type="checkbox" aria-label={`${t('Select','选择')} ${c.name}`} disabled={busy} checked={selected.includes(c.id)} onChange={e=>choose(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/><strong>{c.name}</strong></label><p>{t('Proposed products','候选产物')}：{c.products?.map(p=>p.name||t('Undetermined','待确认')).join(' / ')||data.records.filter(r=>c.recordIds.includes(r.id)).map(r=>r.product.name||t('Undetermined','待确认')).join(' / ')} · {t(`${c.recordIds.length} saved proposals`,`${c.recordIds.length} 条历史推荐`)}{c.scoringTarget?.sharedBaseline&&` · ${t('Shared baseline','共用基准反应')}`}</p></div>)}
    </fieldset>;})}
    <button disabled={busy||!editable||!selected.length} onClick={()=>void assemble()}>{busy?t('Saving substrate list…','正在保存底物清单…'):t('Save and review substrate list','保存并核对底物清单')}</button>

   </section>}
   {!!data.assemblies?.length&&<section aria-label={t('Saved selected plans','已整理的所选方案')}><h4>{t('Saved selected plans','已整理的所选方案')}</h4>{data.assemblies.map(a=><p key={a.id}><button onClick={()=>{setGeneratedScheme('');setAssemblyId(a.id);}}>{t(`View ${a.coveredCount}/${a.selectedCount} entries`,`查看 ${a.coveredCount}/${a.selectedCount} 项整理结果`)}</button> · {new Date(a.createdAt).toLocaleString()} · <a href={`/api/projects/${encodeURIComponent(projectId)}/recommendation-assemblies/${encodeURIComponent(a.id)}/export`}>{t('Download historical records Excel','下载历史记录 Excel')}</a></p>)}</section>}
   {error&&<p role="alert">{error}</p>}
   {schemeId&&<ResearchSchemeCard key={schemeId} projectId={projectId} schemeId={schemeId} editable={editable}/>}
   {assemblyId&&!schemeId&&<section aria-label={t('Selected plan preview','所选方案预览')}>
    {preview.isPending&&<p>{t('Loading saved plan…','正在读取已整理方案…')}</p>}{preview.error&&<p role="alert">{preview.error.message}</p>}
    {preview.data&&<><h4>{t('Review saved substrates before designing conditions','先核对底物清单，再设计条件')}</h4><SelectedSubstrateList candidates={preview.data.result.candidates}/>{preview.data.result.selectionLock?.issues.map(issue=><p role="alert" key={issue}>{issue}</p>)}<button disabled={busy||!editable||!!preview.data.result.selectionLock?.issues.length} onClick={()=>void continueSaved()}>{t('Confirm this list and generate conditions and scores','确认这份清单，生成条件与评分')}</button><p>{t(`${preview.data.result.assembly.coveredCount}/${preview.data.result.assembly.selectedCount} selected entries compiled.`, `已整理 ${preview.data.result.assembly.coveredCount}/${preview.data.result.assembly.selectedCount} 个所选项目。`)}{t(' Missing details are not completed experiment protocols.',' 存在缺项的记录不能视为完整实验操作方案。')}</p>
    {preview.data.sourceWarnings.map(w=><p role="status" key={w}>{w}</p>)}
    <div className="scheme-table selected-plan-preview"><table><thead><tr><th>{t('Substrate','所选底物')}</th><th>{t('Conditions','已有条件')}</th><th>{t('Proposed products','候选产物')}</th></tr></thead><tbody>{preview.data.result.screenings.map(s=><tr key={s.id}><th>{s.label} · {preview.data!.result.candidates.find(c=>c.id===s.candidateId)?.name}<p>{t('Reactant order','反应物顺序')}：{s.reactants?.map(m=>m.name).join(' + ')}</p></th><td>{Object.entries(s.parameters).filter(([,p])=>p.value!=null&&p.value!==''&&p.basis!=='unknown'&&p.evidence?.source?.available!==false).map(([key,p])=>`${t(key,conditionLabels[key]||key)}：${p.value} ${p.unit}`).join('；')||t('No saved conditions; needs clarification','尚无已保存条件，待补充')}<details><summary>{t('Missing details and applicability','待确认项与适用性')}</summary>{s.prerequisites.map((p,i)=><p key={i}>{p}</p>)}</details></td><td>{preview.data!.result.products.filter(p=>p.candidateId===s.candidateId).map(p=>p.product.name||t('Undetermined','待确认')).join(' / ')}</td></tr>)}</tbody></table></div></>}
   </section>}
   <ResearchBranchPanel branches={branches} editable={editable} onBind={bindContext}/>
   <div className="scheme-table recommendation-collection-table" tabIndex={0} aria-label={t('Recommendation details; scroll horizontally on narrow screens','推荐详情，窄屏可左右滚动')}><table><thead><tr>{[t('Ref','编号'),t('Scored substrate','评分底物'),t('Fixed components','固定组分'),t('Proposed product','候选产物'),t('History and checks','来源与核查')].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{data.records.flatMap((r,i)=>{
    if(branches.some(b=>b.id===r.id))return [];
    const matches=data.scoringCandidates.filter(c=>c.recordIds.includes(r.id));
    return (matches.length?matches:[undefined]).map((c,j)=>{const target=c?.scoringTarget;
    return <tr key={r.id+'-'+j}><th>R{i+1}{matches.length>1&&<small> · {t('Shared baseline','共用基准')} {j+1}</small>}</th><td>{target?.status==='resolved'?c?.name:t('Target unresolved','评分对象待明确')}{c?.svg&&<img className="priority-molecule" alt={c.name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}`}/>}<p>{target?.reason}</p></td><td>{target?.fixedReactants?.map(m=>m.name).join(' + ')||'—'}{target?.backgroundVerified===false&&<p>{t('Fixed structures need validation','固定组分结构仍待核查')}</p>}<details><summary>{t('All inputs','全部反应物')}</summary>{r.reactants.map((m,j)=><p key={j}>{m.name} · <code>{m.canonicalSmiles||m.smiles||'—'}</code></p>)}</details></td><td>{r.product.name||t('Undetermined','待确定')}<p><code>{r.product.canonicalSmiles||r.product.smiles||'—'}</code></p></td><td><p>{target?.status==='resolved'?t('Substrate identified; eligible for assessment','底物身份已明确，可评估'):t('Substrate identity or variable role needs clarification','底物身份或可变组分角色待明确')}</p><p>{r.product.canonicalSmiles?t('Product structure parsed; reaction unverified','产物结构可解析，反应尚未验证'):t('Product structure undetermined; this does not block substrate assessment','产物结构待明确，不影响已明确底物的评估')}</p><details><summary>{t(`${r.origins.length} source records`,`${r.origins.length} 条历史来源`)}</summary>{r.origins.map((o,j)=><div key={j}><p>{o.message}</p><p>{o.rationale}</p><small>{o.jobId} / {o.candidateId} · {o.basis}</small></div>)}{r.uncertainties.map((s,j)=><p key={j}>{s}</p>)}</details></td></tr>;
   });})}</tbody></table></div>
   {!!data.total&&<><p>{t(`${targets.length} substrate/background targets identified; product alternatives for the same target are assessed together.`, `已识别 ${targets.length} 个底物／背景评分对象；同一底物在相同固定背景下的不同候选产物合并评估，全部产物仍保留在清单中。`)}</p>{scope==='conversation'&&targets.length>0&&<RecommendationPanel projectId={projectId} kind="conversation" originId={anchorId}/>}</>}
  </>}
 </section>;
}
