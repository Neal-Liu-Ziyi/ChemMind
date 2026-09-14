import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTranslation} from './localization';
import {LiteratureExperimentEntries,type ExperimentEntry} from './LiteratureExperimentEntries';
import {LiteratureCompoundReferences,type CompoundReferences} from './LiteratureCompoundReferences';
import {LiteratureStructures,type LiteratureStructuresData} from './LiteratureStructures';
import {SemanticRoleReview} from './SemanticRoleReview';
type Observation={id:string;categories:string[];origin:string;interpretation:string;measurementKinds:string[];quantities:Array<{kind:string;raw:string}>;methods:string[];operationMentions?:Array<{kind:string;quote:string}>;roleStatements?:Array<{subjectText:string;statedRole:string;quote:string;usageContext:string}>;evidence:{quote:string;pages:number[]};tableRows?:Array<{row:number;cells:Array<{cellId:string;column:number;quote:string}>}>;tableContext?:Array<{quote:string}>};
type Card={structureCandidates?:LiteratureStructuresData;extractionId:string;documentId:string;version:string;reviewSummary?:{staleReviews:number;staleHistory?:Array<{version:number;action:string;reason:string}>};summary?:{text:string;pages:number[]};observations?:{compoundReferences?:CompoundReferences;bindingIssues?:Array<{reason:string}>;experiments?:ExperimentEntry[];records:Observation[];coverage:{sourceChunks:number;recordedChunks:number;records:number;omittedRecords:number}};entityIndex?:Array<{id:string;name:string;role:string;aliases:string[]}>;relationships?:Array<{acid:{name:string};alcohol:{name:string};origin:string;reviewStatus:string;evidence:Array<{quote:string;pages:number[]}>}>};
export function LiteratureKnowledgeCard({projectId,documentId,editable=false}:{projectId:string;documentId:string;editable?:boolean}){
  const {t}=useTranslation(),[open,setOpen]=useState(false),[category,setCategory]=useState('all'),[limit,setLimit]=useState(12);
  const data=useQuery({queryKey:['literature-knowledge-card',projectId,documentId],enabled:open,refetchInterval:q=>q.state.data?.imageRecognition?.available&&q.state.data.cards.some(c=>c.structureCandidates?.imageRegions.some(i=>!i.recognition||['queued','running'].includes(i.recognition.state)))?5000:false,queryFn:async()=>{
    const r=await fetch(`/api/projects/${encodeURIComponent(projectId)}/knowledge-cards?documentId=${encodeURIComponent(documentId)}`);
    if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));
    if(!r.ok)throw new Error(t('Unable to load knowledge card','无法读取知识卡'));
    return await r.json() as {cards:Card[];imageRecognition?:{available:boolean}};
  }});
  const card=data.data?.cards?.[0];
  const observations=(card?.observations?.records||[]).filter(r=>category==='all'||r.categories.includes(category));
  const originLabels:Record<string,string>={'this-study':t('Explicitly this study','原句明确指向本文'),'cited-work':t('Cited research','引用研究'),mixed:t('Mixed origins','来源混合，待核查'),unclear:t('Study origin unresolved','实验归属待核查')};
  const measurementLabels:Record<string,string>={'isolated-yield':t('Isolated yield','分离收率'),'analytical-yield':t('Analytical yield','分析收率'),conversion:t('Conversion','转化率'),selectivity:t('Selectivity','选择性'),'yield-unspecified':t('Yield basis unspecified','收率口径未明确')};
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Knowledge card: entities and reaction evidence','知识卡：实体与反应依据')}</summary>
    {data.isFetching&&<p>{t('Loading…','正在读取…')}</p>}{data.isError&&<p role="alert">{data.error.message}</p>}{data.isSuccess&&!card&&<p>{t('Prepare source chunks to create this card.','请先生成来源切片，以建立知识卡。')}</p>}
    {card&&<><p>{t('Automatically extracted, not researcher-verified. Entity mentions alone do not prove an experimental relationship.','以下为自动提取、未经人工核验的记录。实体提及本身不证明实验关系。')}</p>
      {card.structureCandidates&&<LiteratureStructures data={card.structureCandidates} projectId={projectId} documentId={documentId} extractionId={card.extractionId} editable={editable}/>}
      <p>{card.entityIndex?.map(e=>e.name).join(' · ')||t('No indexed chemical names','尚无已索引化学名称')}</p>
      {!!card.observations?.bindingIssues?.length&&<p>{t(`${card.observations.bindingIssues.length} records have unresolved layout or reference scope and were not linked into experiment entries.`,`有 ${card.observations.bindingIssues.length} 处版面或指代范围尚未核清，未生成实验关联。`)}</p>}
      {card.observations?.experiments&&<LiteratureExperimentEntries entries={card.observations.experiments} staleReviews={card.reviewSummary?.staleReviews||0} staleHistory={card.reviewSummary?.staleHistory} editable={editable} projectId={projectId} documentId={documentId}/>}
      {card.observations?.compoundReferences&&<LiteratureCompoundReferences value={card.observations.compoundReferences} projectId={projectId} documentId={documentId}/>}
      <SemanticRoleReview key={documentId} projectId={projectId} documentId={documentId} editable={editable}/>
      {card.observations&&<section aria-label={t('Structured literature excerpts','结构化文献摘录')}>
        <h4>{t('Conditions, measurements and methods','条件、结果口径与方法')}</h4>
        <p>{t(`${card.observations.coverage.records} records from ${card.observations.coverage.recordedChunks} of ${card.observations.coverage.sourceChunks} source chunks.`,`${card.observations.coverage.records} 条摘录，来自 ${card.observations.coverage.sourceChunks} 个来源切片中的 ${card.observations.coverage.recordedChunks} 个。`)}</p>
        <p>{t('Automatically organized source text. Values are not yet assigned to a verified experiment; literature results are not project measurements.','以下为自动整理的原文记录。数值尚未绑定到已核实的具体实验；文献结果不等于本项目实测结果。')}</p>
        <label>{t('Show records','筛选摘录')} <select value={category} onChange={e=>{setCategory(e.target.value);setLimit(12);}}>{[['all',t('All','全部')],['conditions',t('Conditions','条件')],['measurement',t('Measurements','结果口径')],['method',t('Methods','分析方法')],['operation',t('Operation wording','操作表述')],['chemical-role',t('Chemical roles','化学角色')],['table',t('Tables','表格')]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        {!observations.length&&<p>{t('No matching structured excerpts yet; this does not establish absence from the paper.','尚无这类结构化摘录，不代表论文没有相关内容。')}</p>}
        {observations.slice(0,limit).map(r=><details key={r.id}><summary>{originLabels[r.origin]||r.origin} · {r.methods.length?r.methods.join(' / '):r.measurementKinds.length?r.measurementKinds.map(m=>measurementLabels[m]||m).join(' / '):r.roleStatements?.length?t('Stated chemical roles','原文角色表述'):r.operationMentions?.length?t('Operation wording','操作表述'):t('Reported conditions','原文条件')} · {t('Page','第')} {r.evidence.pages.join(', ')}{t('',' 页')}</summary>
          {r.interpretation==='predicted'&&<p>{t('Prediction or calculation mentioned','涉及预测或计算值')}</p>}
          {r.interpretation==='mixed-predicted-and-reported'&&<p>{t('Predicted and reported values occur together; they have not been assigned separately.','预测值与报告值共现，尚未逐一对应。')}</p>}
          {!!r.quantities.length&&<p>{t('Values mentioned, experiment assignment pending','原句提及数值，实验对应待核查')}：{r.quantities.map(q=>q.raw).join('；')}</p>}
          {!!r.operationMentions?.length&&<div><p>{t('Operation words in the source; whether performed and on which material remains unassessed.','原文操作词语；是否实际执行及作用对象仍待核查。')}</p>{r.operationMentions.map((o,i)=><p key={i}>{({ 'magnetic-stirring':t('Magnetic stirring','磁力搅拌'),'magnetic-separation':t('Magnetic separation','磁性分离'),filtration:t('Filtration','过滤'),centrifugation:t('Centrifugation','离心'),washing:t('Washing','洗涤'),drying:t('Drying','干燥'),distillation:t('Distillation','蒸馏')} as Record<string,string>)[o.kind]||o.kind}：<q>{o.quote}</q></p>)}</div>}
          {!!r.roleStatements?.length&&<div><p>{t('Roles explicitly stated in the source; subject identity and experiment assignment require review.','原文明确表述的用途；主体身份和具体实验对应仍待核查。')}</p>{r.roleStatements.map((s,i)=><p key={i}>{s.subjectText} — {({catalyst:t('Catalyst','催化剂'),solvent:t('Solvent','溶剂'),substrate:t('Substrate','底物'),reagent:t('Reagent','试剂'),'internal-standard':t('Internal standard','内标')} as Record<string,string>)[s.statedRole]||s.statedRole} · {({analytical:t('Analytical context','分析测量语境'),reaction:t('Reaction context','反应语境'),mixed:t('Mixed context','混合语境'),unresolved:t('Context unresolved','用途语境待核查')} as Record<string,string>)[s.usageContext]}<br/><q>{s.quote}</q></p>)}</div>}
          {!!r.tableRows?.length&&<p>{t(`${r.tableRows.length} source rows retained with cell identities and headers/notes; row interpretation is unreviewed.`, `保留 ${r.tableRows.length} 个来源表格行及单元格、表头／脚注；行内关系尚未核验。`)}</p>}
          <p className="document-block-text">{r.evidence.quote}</p>
          {r.evidence.pages.map(p=><a key={p} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${p}`} target="_blank" rel="noreferrer">{t('Original PDF page','原 PDF 页')} {p} </a>)}
        </details>)}
        {observations.length>limit&&<button onClick={()=>setLimit(n=>n+12)}>{t('Show more excerpts','显示更多摘录')}</button>}
        {card.observations.coverage.omittedRecords>0&&<p>{t(`${card.observations.coverage.omittedRecords} additional records exceeded this extraction limit.`, `另有 ${card.observations.coverage.omittedRecords} 条记录超出本次抽取上限。`)}</p>}
      </section>}
      {card.relationships?.length?card.relationships.map((r,i)=><div key={i}><strong>{r.acid.name} ＋ {r.alcohol.name}</strong><p>{t('Explicit reaction statement in this paper','本文明确反应表述')}</p>{r.evidence.map((e,j)=><p key={j}>{e.quote} {e.pages.map(p=><a key={p} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${p}`} target="_blank" rel="noreferrer">{t('Page','第')} {p}{t('',' 页')} </a>)}</p>)}</div>):<p>{t('No explicit reaction pairing has been extracted yet; this does not mean the paper contains none.','尚未提取到明确反应配对，不代表论文中不存在。')}</p>}
    </>}
  </details>;
}
