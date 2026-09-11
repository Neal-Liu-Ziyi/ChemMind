import {useState} from 'react';
import {useTranslation} from './localization';
type Evidence={quote:string;pages:number[]};
export type CompoundReferences={definitions:Array<{id:string;label:string;entityId:string;name:string;evidence:Evidence}>;references:Array<{id:string;label:string;status:string;name?:string;definitionIds:string[];evidence:Evidence}>;unresolved:number};
export function LiteratureCompoundReferences({value,projectId,documentId}:{value:CompoundReferences;projectId:string;documentId:string}){
 const {t}=useTranslation(),[limit,setLimit]=useState(12);
 const pages=(e:Evidence)=>e.pages.map(p=><a key={p} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${p}`} target="_blank" rel="noreferrer">{t('Original PDF page','原 PDF 页')} {p} </a>);
 return <section aria-label={t('Compound number references','化合物编号引用')}><h4>{t('Compound number references','化合物编号引用')}</h4>
  <p>{t('Names are linked only from explicit source definitions. A number does not establish a structure, reaction role or same-experiment relationship.','只依据原文中的明确名称与编号记录进行关联。编号不能证明分子结构、反应角色或同一实验关系。')}</p>
  <p>{t(`${value.definitions.length} definition records; ${value.references.length} references; ${value.unresolved} unresolved.`,`${value.definitions.length} 条名称编号记录；${value.references.length} 处编号引用；${value.unresolved} 处待核查。`)}</p>
  {!value.definitions.length&&!value.references.length&&<p>{t('No supported number references extracted yet.','尚未提取到支持范围内的名称编号引用。')}</p>}
  {value.references.slice(0,limit).map(r=><details key={r.id}><summary>{t('Number','编号')} {r.label} · {r.status==='source-linked-unreviewed'?`${r.name} · ${t('Source-linked, unreviewed','已关联原文，待核验')}`:r.status==='ambiguous'?t('Multiple definitions; unresolved','有多个名称定义，待核查'):r.status==='cited-scope-unresolved'?t('Cited context; unresolved','引用研究范围，待核查'):t('Definition not found','未找到明确名称定义')}</summary>
   <p>{r.evidence.quote}</p>{pages(r.evidence)}
   {value.definitions.filter(d=>r.definitionIds.includes(d.id)).map(d=><div key={d.id}><p>{t('Definition source','名称定义来源')}：{d.evidence.quote}</p>{pages(d.evidence)}</div>)}
  </details>)}
  {value.references.length>limit&&<button onClick={()=>setLimit(n=>n+12)}>{t('Show more references','显示更多编号引用')}</button>}
  {!!value.definitions.length&&<details><summary>{t('All name/number records','名称与编号记录')}</summary>{value.definitions.map(d=><div key={d.id}><p>{d.label} → {d.name}：{d.evidence.quote}</p>{pages(d.evidence)}</div>)}</details>}
 </section>;
}
