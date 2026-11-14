import {useState} from 'react';
import {useTranslation} from './localization';
import type {ChatCitation} from './research-chat-api';
import './reaction-candidates.css';
import {ReactionCandidateReview} from './ReactionCandidateReview';
import {ReactionElementAudit,type ElementSourceAudit} from './ReactionElementAudit';
import {RecommendationCollectionPanel} from './RecommendationCollectionPanel';
type Structure={name:string;smiles:string;canonicalSmiles:string|null;status:'validated'|'invalid'|'missing';svg:string|null};
export type ReactionCandidate={substrateClasses?:Array<{name:string;canonicalSmiles:string;group:{id:string;name:string;english:string}}>;id:string;title:string;sourceAudit?:ElementSourceAudit;basis:'hypothesis'|'literature-linked';authority:'planning-draft';reactionVerified:false;structureStatus:'validated'|'invalid'|'incomplete';reactants:Structure[];product:Structure;rationale:string;evidence:Array<{sourceId:string;title:string;quote:string;pages:number[];kind:string}>;uncertainties:string[];validationPlan:string[];missingInformation:string[];warnings:string[];reactionSvg:string|null};
function download(name:string,content:string,type:string){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function ReactionCandidateCards({cards,citations,onPreview,projectId,jobId}:{cards:ReactionCandidate[];citations:ChatCitation[];onPreview:(source:ChatCitation)=>void;projectId?:string;jobId?:string}){
 const {t}=useTranslation();const [notice,setNotice]=useState(''),[showCollection,setShowCollection]=useState(false);
 const groups=new Map<string,{name:string;english:string;members:Map<string,string>}>();
 for(const card of cards)for(const c of card.substrateClasses||[]){if(!groups.has(c.group.id))groups.set(c.group.id,{...c.group,members:new Map()});groups.get(c.group.id)!.members.set(c.canonicalSmiles||c.name,c.name);}
 const structure=(m:Structure,key:string)=><div key={key} className="reaction-candidate-molecule"><strong>{m.name||t('Unnamed structure','未命名结构')}</strong>{m.svg&&<img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.svg)}`} alt={m.name||t('Molecular structure','分子结构')}/>}<code>{m.canonicalSmiles||m.smiles||t('Structure undetermined','结构待确定')}</code><small>{m.status==='validated'?t('SMILES parsed','SMILES 校验通过'):m.status==='invalid'?t('SMILES invalid; do not use as a verified structure','SMILES 无效，不能作为已校验结构使用'):t('Specific structure required','需补充具体结构')}</small></div>;
 return <section className="reaction-candidates" aria-label={t('Reaction candidates','反应候选卡')}>
  {!!groups.size&&<section aria-label={t('Recommended substrate classes','推荐底物分类')}><h3>{t('Recommended substrate classes','推荐底物分类')}</h3><p>{t('Structural classes of variable substrates; fixed reactants are excluded.','按可变底物结构分类，不将固定反应物计入推荐类别。')}</p><ul>{[...groups].map(([id,g])=><li key={id}><strong>{t(g.english,g.name)}</strong>：{[...g.members.values()].join('、')}</li>)}</ul></section>}
  {cards.map(card=><article className="reaction-candidate" key={card.id}>
    <h3>{card.title}</h3><p className="reaction-candidate-basis">{card.basis==='literature-linked'?t('Literature-linked candidate · requires review','文献关联候选 · 待核查'):t('Research hypothesis · unverified','研究假设 · 尚未验证')}</p>
    <p>{t('Structure validation does not establish reaction feasibility or experimental success.','结构校验通过不代表反应可行，也不代表已经取得实验结果。')}</p>
    <h4>{t('Proposed substrates','候选底物')}</h4><div className="reaction-candidate-structures">{card.reactants.map((m,i)=>structure(m,`${i}`))}</div>
    <h4>{t('Candidate product','候选产物')}</h4>{structure(card.product,'product')}
    <p>{card.rationale}</p><ReactionElementAudit audit={card.sourceAudit}/>
    {[[t('Missing information','尚需明确'),card.missingInformation],[t('Alternatives and uncertainty','其他可能性与不确定性'),card.uncertainties],[t('How to test the candidate','如何验证候选'),card.validationPlan],[t('Checks','核查提示'),card.warnings]].map(([label,items])=>(items as string[]).length>0&&<div key={label as string}><h4>{label as string}</h4><ul>{(items as string[]).map((item,i)=><li key={i}>{item}</li>)}</ul></div>)}
    {card.evidence.length>0&&<details><summary>{t('Supporting source excerpts — reaction interpretation remains unverified','关联原文摘录——是否支持该反应仍需核查')}</summary>{card.evidence.map((e,i)=>{const citation=citations.find(c=>c.id===e.sourceId);return <div key={i}><p>{e.title}{e.pages.length>0&&` · ${t('Pages','页码')} ${e.pages.join(', ')}`}</p><blockquote>{e.quote}</blockquote>{citation&&<button type="button" onClick={()=>onPreview(citation)}>{t('Open source','打开来源')}</button>}</div>;})}</details>}
    <div className="reaction-candidate-actions">
      <button type="button" disabled={card.product.status!=='validated'} onClick={()=>void navigator.clipboard.writeText(card.product.canonicalSmiles!).then(()=>setNotice(t('Product SMILES copied.','已复制产物 SMILES。'))).catch(()=>setNotice(t('Copy failed; select the SMILES text to copy.','复制失败，请选中 SMILES 文本复制。')))}>{t('Copy product SMILES','复制产物 SMILES')}</button>
      <button type="button" disabled={!card.reactionSvg} onClick={()=>download(`${card.id}.svg`,card.reactionSvg!,'image/svg+xml')}>{t('Export reaction diagram (SVG)','导出反应示意图（SVG）')}</button>
      <button type="button" onClick={()=>download(`${card.id}.json`,JSON.stringify({...card,citations:citations.filter(c=>card.evidence.some(e=>e.sourceId===c.id))},null,2),'application/json')}>{t('Export candidate and evidence','导出候选与依据')}</button>
    </div>
    {projectId&&jobId&&<ReactionCandidateReview projectId={projectId} jobId={jobId} candidateId={card.id}/>}
  </article>)}
  {notice&&<p role="status">{notice}</p>}
  {projectId&&jobId&&<><button type="button" onClick={()=>setShowCollection(v=>!v)}>{t('Full recommendation collection and substrate scores','查看截至此处的完整推荐清单与底物评分')}</button>{showCollection&&<RecommendationCollectionPanel projectId={projectId} anchorId={jobId}/>}</>}
 </section>;
}
