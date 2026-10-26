import {useState} from 'react';
import {useTranslation} from './localization';

export type ResearchBranch={id:string;title:string;recordKind:string;rationale:string;reactants:Array<{name:string}>;product:{name:string};origins:Array<{jobId:string;message:string}>;contextLink:{status:string;method?:string;targetRecordId?:string;label:string;reason:string;assumed?:boolean;options:Array<{recordId:string;label:string}>}};
function Branch({branch,onBind,editable}:{branch:ResearchBranch;onBind:(branchId:string,targetId:string)=>Promise<void>;editable:boolean}){
 const {t}=useTranslation(),[choice,setChoice]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const link=branch.contextLink;
 return <article>
  <h4>{branch.title||branch.product.name} · {branch.recordKind==='control'?t('Control proposal','对照设想'):t('Mechanistic branch','机理分支')}</h4>
  <p>{branch.rationale}</p>
  <p>{t('Proposed product','预测产物')}：{branch.product.name||t('Undetermined','待明确')} · {t('Not experimentally verified','尚未实验验证')}</p>
  <p>{link.status==='linked'?`${t('Linked reaction','关联反应')}：${link.label}`:t('Reaction background needs linking','尚未绑定具体反应背景')}</p>
  <p>{link.reason}{link.status==='linked'&&` ${link.method==='researcher'?t('Chosen by researcher.','由研究人员选择。'):t('Matched to the unique compatible earlier model reaction.','关联到当前对话中唯一兼容的前期模型反应。')}`}</p>
  {!!link.options.length&&editable&&<div><label>{t('Choose a historical reaction background','选择历史反应背景')}<select value={choice||link.targetRecordId||''} onChange={e=>setChoice(e.target.value)} disabled={busy}><option value="">{t('Choose one','请选择')}</option>{link.options.map(o=><option key={o.recordId} value={o.recordId}>{o.label}</option>)}</select></label><button disabled={busy||!(choice||link.targetRecordId)} onClick={async()=>{setBusy(true);setError('');try{await onBind(branch.id,choice||link.targetRecordId!);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{busy?t('Saving…','保存中…'):t('Use this background','关联此反应背景')}</button></div>}
  {error&&<p role="alert">{error}</p>}
  <details><summary>{t('Original record and sources','原始记录与来源')}</summary><p>{branch.reactants.map(m=>m.name).join(' + ')}</p>{branch.origins.map((o,i)=><p key={i}>{o.message}<br/><small>{o.jobId}</small></p>)}</details>
 </article>;
}
export function ResearchBranchPanel({branches,onBind,editable}:{branches?:ResearchBranch[];onBind:(branchId:string,targetId:string)=>Promise<void>;editable:boolean}){
 const {t}=useTranslation();if(!branches?.length)return null;
 return <section className="scheme-card" aria-label={t('Mechanisms and controls','机理分支与对照')}><h4>{t('Mechanisms and controls','机理分支与对照')} · {branches.length}</h4><p>{t('These hypotheses are retained alongside their reaction background. They are not separate substrate scoring targets. Linked branches accompany the selected experiment plan.','这些设想保留在对应反应背景下，不单独占用底物评分名额。选中相关底物时，已关联的分支会随实验方案一起整理。')}</p>{branches.map(branch=><Branch key={branch.id} branch={branch} onBind={onBind} editable={editable}/>)}</section>;
}

export type SavedResearchBranch={recordId:string;kind:string;title:string;rationale?:string;proposedProduct?:{name?:string};contextLink?:{label?:string};uncertainties?:string[]};
export function SavedResearchBranches({branches}:{branches?:SavedResearchBranch[]}){
 const {t}=useTranslation();if(!branches?.length)return null;
 return <section aria-label={t('Retained research hypotheses','保留的机理与对照设想')}><h4>{t('Retained research hypotheses','保留的机理与对照设想')}</h4><p>{t('Historical hypotheses accompany the selected plan and exports. They are not extra substrate targets or experimentally verified conclusions.','历史设想随所选方案和下载文件保留，不额外计为底物，也不代表已验证结论。')}</p>{branches.map(b=><details key={b.recordId}><summary>{b.title} · {b.kind==='control'?t('Control proposal','对照设想'):t('Mechanistic branch','机理分支')}</summary><p>{t('Reaction background','反应背景')}：{b.contextLink?.label||t('Needs linking to a specific reaction','待关联具体反应')}</p><p>{b.rationale}</p><p>{t('Proposed product','预测产物')}：{b.proposedProduct?.name||t('Undetermined','待明确')}</p>{b.uncertainties?.map((u,i)=><p key={i}>{u}</p>)}</details>)}</section>;
}
