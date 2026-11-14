import {useTranslation} from './localization';
type Molecule={name?:string;canonicalSmiles?:string|null;smiles?:string};
export type SelectedSubstrate={id:string;name:string;reactants?:Molecule[];scoringTarget?:{reactantIndex?:number;fixedReactants?:Molecule[]};backgroundResolution?:unknown};
export function SelectedSubstrateList({candidates,fixedConditions=false}:{candidates:SelectedSubstrate[];fixedConditions?:boolean}){
 const {t}=useTranslation();
 if(fixedConditions)return <section aria-label={t('Fixed reactant combinations','固定底物组合')}><h4>{t('Fixed reactant combinations','固定底物组合')} · {candidates.length}</h4><p>{t('All reactant identities stay fixed; only reaction conditions vary.','每套组合中的全部底物身份保持不变，仅筛选反应条件。')}</p>{candidates.map((c,i)=><div key={c.id}><strong>{t(`Combination ${i+1}`,`组合 ${i+1}`)}</strong><div className="scheme-table"><table><thead><tr><th>{t('Reactant','底物')}</th><th>{t('Structure notation (SMILES)','结构表示（SMILES）')}</th></tr></thead><tbody>{c.reactants?.map((m,j)=><tr key={j}><th>{m.name}</th><td><code>{m.canonicalSmiles||m.smiles||'—'}</code></td></tr>)}</tbody></table></div></div>)}</section>;
 return <section aria-label={t('Saved substrate list','已保存底物清单')}>
  <h4>{t('Saved substrate list','已保存底物清单')} · {candidates.length}</h4>
  <p>{t('Check the variable substrate and fixed reactants together. Conditions are generated for these saved entries; changing substrates requires a new selection.','请同时核对可变底物和固定组分。条件按这份清单逐项生成；更换底物需要重新选择并保存清单。')}</p>
  <div className="scheme-table"><table><thead><tr><th>{t('Selected substrate','所选底物')}</th><th>{t('Fixed reactants','固定组分')}</th><th>{t('Structure notation (SMILES)','结构表示（SMILES）')}</th></tr></thead><tbody>{candidates.map((c,i)=>{
   const index=c.scoringTarget?.reactantIndex,variable=index==null?undefined:c.reactants?.[index];
   const fixed=c.scoringTarget?.fixedReactants||c.reactants?.filter((_,j)=>j!==index)||[];
   return <tr key={c.id}><th>{i+1}. {c.name}</th><td>{fixed.map(m=>m.name).join(' + ')||t('Needs clarification','待明确')}{!!c.backgroundResolution&&<p>{t('Inherited historical model background; please verify.','沿用历史模型背景，请核对是否符合本次研究。')}</p>}</td><td><code>{variable?.canonicalSmiles||variable?.smiles||'—'}</code></td></tr>;
  })}</tbody></table></div>
  <p className="scheme-note">{t('SMILES describes connectivity, not a molecular formula: methanol is CO (formula CH₄O); carbon monoxide is [C-]#[O+].','SMILES 表示原子连接方式，不是分子式：甲醇写作 CO（分子式 CH₄O）；一氧化碳写作 [C-]#[O+]。')}</p>
 </section>;
}
