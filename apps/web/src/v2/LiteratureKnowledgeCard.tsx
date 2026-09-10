import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Card={documentId:string;version:string;summary?:{text:string;pages:number[]};entityIndex?:Array<{id:string;name:string;role:string;aliases:string[]}>;relationships?:Array<{acid:{name:string};alcohol:{name:string};origin:string;reviewStatus:string;evidence:Array<{quote:string;pages:number[]}>}>};
export function LiteratureKnowledgeCard({projectId,documentId}:{projectId:string;documentId:string}){
  const {t}=useTranslation(),[open,setOpen]=useState(false);
  const data=useQuery({queryKey:['literature-knowledge-card',projectId,documentId],enabled:open,queryFn:async()=>{
    const r=await fetch(`/api/projects/${encodeURIComponent(projectId)}/knowledge-cards?documentId=${encodeURIComponent(documentId)}`);
    if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));
    if(!r.ok)throw new Error(t('Unable to load knowledge card','无法读取知识卡'));
    return await r.json() as {cards:Card[]};
  }});
  const card=data.data?.cards?.[0];
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Knowledge card: entities and reaction evidence','知识卡：实体与反应依据')}</summary>
    {data.isFetching&&<p>{t('Loading…','正在读取…')}</p>}{data.isError&&<p role="alert">{data.error.message}</p>}{data.isSuccess&&!card&&<p>{t('Prepare source chunks to create this card.','请先生成来源切片，以建立知识卡。')}</p>}
    {card&&<><p>{t('Automatically extracted, not researcher-verified. Entity mentions alone do not prove an experimental relationship.','以下为自动提取、未经人工核验的记录。实体提及本身不证明实验关系。')}</p>
      <p>{card.entityIndex?.map(e=>e.name).join(' · ')||t('No indexed chemical names','尚无已索引化学名称')}</p>
      {card.relationships?.length?card.relationships.map((r,i)=><div key={i}><strong>{r.acid.name} ＋ {r.alcohol.name}</strong><p>{t('Explicit reaction statement in this paper','本文明确反应表述')}</p>{r.evidence.map((e,j)=><p key={j}>{e.quote} {e.pages.map(p=><a key={p} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${p}`} target="_blank" rel="noreferrer">{t('Page','第')} {p}{t('',' 页')} </a>)}</p>)}</div>):<p>{t('No explicit reaction pairing has been extracted yet; this does not mean the paper contains none.','尚未提取到明确反应配对，不代表论文中不存在。')}</p>}
    </>}
  </details>;
}
