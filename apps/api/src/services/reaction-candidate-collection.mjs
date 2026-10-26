import {createHash} from 'node:crypto';
import {depictMolecule} from '@auto-r/chemistry';
import {classifyRecommendationCompound} from './recommendation-chemistry.mjs';
import {recommendationRecordKind,isResearchBranch,annotateReactionContexts,branchContext} from './recommendation-record-context.mjs';
import {resolveSchemeReactants} from './scheme-structure-resolution.mjs';

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,24);
const unique=values=>[...new Set(values.filter(Boolean))];
const molKey=m=>m?.canonicalSmiles||((m?.status==='validated'||m?.structureStatus==='validated')?m.smiles:null);
// Identical unvalidated fixed inputs establish a comparison background only,
// never a validated molecular identity or evidence of reaction feasibility.
const backgroundKey=m=>molKey(m)||(m?.smiles?`unverified:${m.smiles}`:null);
const compact=m=>({name:m?.name||'',smiles:m?.smiles||m?.canonicalSmiles||'',canonicalSmiles:molKey(m)||null,status:m?.status||m?.structureStatus||(m?.canonicalSmiles?'validated':'missing')});
const cell=v=>String(v??'').replaceAll('|','\\|').replaceAll('\n',' ');

// Saved chat results are the durable ledger. Summaries are derived views, never new recommendations.
export function collectReactionCandidates(jobs=[]){
 const records=new Map();let occurrenceCount=0;
 for(const job of [...jobs].sort((a,b)=>a.sequence-b.sequence)){
  if(job.state!=='completed')continue;
  for(const [index,card] of (job.result?.reactionCandidates||[]).entries()){
   occurrenceCount++;
   const reactants=(card.reactants||[]).map(compact),product=compact(card.product);
   // Unknown/invalid identities must not be merged by name or by a shared first reactant.
   const recordKind=recommendationRecordKind({...card,reactants},job.message);
   const identity=reactants.length&&reactants.every(m=>molKey(m))&&molKey(product)?[reactants.map(molKey).sort(),molKey(product),...(isResearchBranch({recordKind})?[recordKind]:[])]:[job.id,card.id||index];
   const id=`REC-${hash(identity)}`,origin={jobId:job.id,candidateId:card.id,sequence:job.sequence,sessionId:job.sessionId||job.session_id||null,message:job.message,basis:card.basis||'hypothesis',rationale:card.rationale||'',evidence:card.evidence||[],uncertainties:card.uncertainties||[],validationPlan:card.validationPlan||[],warnings:card.warnings||[],sourceAudit:card.sourceAudit||null};
   const previous=records.get(id);
   if(previous){
    previous.origins.push(origin);previous.uncertainties=unique([...previous.uncertainties,...origin.uncertainties]);
    const roles=(card.variableReactantIndices||[]).map(i=>molKey(reactants[i])).filter(Boolean);
    previous.variableReactantIndices=[...new Set([...previous.variableReactantIndices,...previous.reactants.flatMap((m,i)=>roles.includes(molKey(m))?[i]:[])])];
    continue;
   }
   records.set(id,{id,recordKind,title:card.title||'',reactants,product,basis:card.basis||'hypothesis',variableReactantIndices:card.variableReactantIndices||[],rationale:card.rationale||'',uncertainties:card.uncertainties||[],structureStatus:card.structureStatus||'incomplete',origins:[origin]});
  }
 }
 return {version:'recommendation-collection-v1',records:[...records.values()],occurrenceCount,total:records.size,duplicateCount:occurrenceCount-records.size,coverage:'all-saved-structured-recommendations',scope:'current-conversation; original evidence levels retained'};
}

export function collectionSummary(collection,language='zh'){
 const en=language==='en',scope=collection.scope==='project'?'本项目历史对话':'本对话',intro=en?`Collected all ${collection.total} distinct saved reaction/product proposals in ${collection.scope==='project'?'this project':'this conversation'} (${collection.occurrenceCount} occurrences; ${collection.duplicateCount} exact repeats merged).`:`已汇总${scope}保存的全部 ${collection.total} 条不同底物—产物推荐（原始 ${collection.occurrenceCount} 条，合并 ${collection.duplicateCount} 条完全重复记录）。`;
 const rows=collection.records.map((r,i)=>`| R${i+1} | ${cell(r.reactants.map(m=>m.name||m.smiles||'待确认').join(' + '))} | ${cell(r.product.name||r.product.smiles||'结构待确认')} | ${cell(unique(r.origins.map(o=>o.basis==='literature-linked'?(en?'Literature-linked; applicability unverified':'文献关联，适用性待核查'):(en?'Unverified hypothesis':'待验证假说'))).join('；'))} |`);
 return [intro,'',en?'| Ref | Substrates | Proposed product | Basis |':'| 编号 | 推荐底物组合 | 候选产物 | 原有依据类型 |','|---|---|---|---|',...rows,'',en?'This is an inventory, not a new selection. Invalid or undetermined structures are retained for review. See the full collection below for structures, sources, scoring and exports.':'这是完整清单，不是重新筛选。结构无效或待确定的条目仍保留并标注；具体结构、历史来源、评分及下载见下方完整推荐清单。',en?'Earlier prose-only suggestions without saved structured cards are not included; they cannot be claimed as fully recovered.':'覆盖范围为已保存的结构化推荐卡；早期仅写在文字中、没有结构化记录的建议不计入上述数量。'].join('\n');
}
export function isCompleteCollectionRequest(message=''){
 const text=message.trim();
 if(/实验方案|实验计划|条件[\s\S]{0,40}产物|excel|xlsx|experiment.*plan/i.test(text))return false;
 if(/不要|不用|别|取消|为什么|如何|能否|能不能|是否|只要|只看|仅|前\s*\d+|top\s*\d+|筛选|评分|打分|新增|生成|修改|比较|不包括|排除|dont|don't|do not|why|how|only|except/i.test(text))return false;
 return /汇总|总结|整理|列出|列一下|summari[sz]e|list|collect/i.test(text)&&/推荐|候选|之前.*产物|前面.*产物|recommend|candidate|previous.*products/i.test(text);
}

// Compare a variable reactant only when one role is explicit or the saved set
// contains a sibling with the same other components. Never choose index zero.
export function resolveScoringTargets(candidates){
 const contexts=new Map();
 const roles=c=>[...new Set(c.variableReactantIndices||[])].filter(i=>Number.isInteger(i)&&i>=0&&i<c.reactants.length);
 for(const c of candidates){
  const explicit=c.reactants?.length?roles(c):[];
  for(const [i,m] of (c.reactants||[]).entries()){
   // An explicit exploration axis must not create comparisons along another axis.
   if(explicit.length&&(explicit.length!==1||explicit[0]!==i))continue;
   const fixed=c.reactants.filter((_,j)=>j!==i),keys=fixed.map(backgroundKey);
   if(!fixed.length||keys.some(k=>!k)||!molKey(m))continue;
   const key=hash(keys.sort()),group=contexts.get(key)||new Set();group.add(molKey(m));contexts.set(key,group);
  }
 }
 return candidates.flatMap(c=>{
  if(!c.reactants?.length)return {...c,scoringTarget:c.scoringTarget||{version:'variable-substrate-v1',status:'resolved',basis:'saved-substrate-candidate',fixedReactants:[]}};
  const explicit=roles(c);
  const inferred=c.reactants.flatMap((m,i)=>{const keys=c.reactants.filter((_,j)=>i!==j).map(backgroundKey);return keys.length&&keys.every(Boolean)&&molKey(m)&&(contexts.get(hash(keys.sort()))?.size||0)>1?[i]:[];});
  const retained=c.scoringTarget?.version==='variable-substrate-v2'&&c.scoringTarget.status==='resolved'?c.reactants.flatMap((m,i)=>molKey(m)===c.canonicalSmiles&&hash(c.reactants.filter((_,j)=>i!==j).map(backgroundKey).sort())===c.scoringTarget.contextKey?[i]:[]):[];
  const indices=explicit.length?explicit:retained.length===1?retained:c.reactants.length===1?[0]:inferred;
  if(!indices.length||explicit.length>1){
   const reason=indices.length?'多个组分均发生变化，需明确比较的可变组分；未自动选择第一个反应物。':'缺少明确的可变组分或同一固定背景下的对照候选；未自动选择第一个反应物。';
   return {...c,name:c.reactants.map(m=>m.name||m.smiles).join(' + '),canonicalSmiles:null,svg:null,disposition:'excluded',exclusionReasons:unique([...(c.exclusionReasons||[]),reason]),scoringTarget:{version:'variable-substrate-v1',status:'unresolved',reason,fixedReactants:[]}};
  }
  // A baseline may be a member of several single-variable comparisons. Keep
  // one target per background, linked to the original experiment (not new experiments).
  return indices.map(index=>{
   const focus=c.reactants[index],fixedReactants=c.reactants.filter((_,i)=>i!==index),canonicalSmiles=molKey(focus),contextKey=hash(fixedReactants.map(backgroundKey).sort());
   const sourceCandidateIds=c.sourceCandidateIds||[c.id];
   return {...c,id:indices.length>1?`${c.id}-AXIS-${contextKey}`:c.id,sourceCandidateIds,name:focus.name||canonicalSmiles,canonicalSmiles,svg:null,scaffold:null,verification:{...c.verification,structure:canonicalSmiles?'parsed':'invalid'},scoringTarget:{version:'variable-substrate-v2',status:canonicalSmiles?'resolved':'unresolved',basis:explicit.length?'explicit-variable-role':c.reactants.length===1?'sole-proposed-substrate':'shared-fixed-components',reactantIndex:index,fixedReactants,backgroundVerified:fixedReactants.length>0&&fixedReactants.every(m=>!!molKey(m)),contextKey,sharedBaseline:indices.length>1||c.scoringTarget?.sharedBaseline===true,reason:!canonicalSmiles?'可变底物结构待核实':!fixedReactants.length?'只保存了该底物结构，固定反应背景未完整记录；评分需保留此限制。':''}};
  });
 });
}

export async function decorateScoringTargets(candidates){
 const resolved=resolveScoringTargets(candidates);
 for(const c of resolved){
  if(!c.reactants?.length||!c.canonicalSmiles)continue;
  const chemistry=await classifyRecommendationCompound(c.canonicalSmiles);
  c.categoryId=chemistry.group.id;c.categoryIds=chemistry.tags.map(t=>t.id);c.categoryLabel=chemistry.group.name;
  c.svg=await depictMolecule(c.canonicalSmiles);
 }
 return resolved;
}

export async function collectionScoringCandidates(collection,bindings=[]){
 await annotateReactionContexts(collection,bindings);
 const candidates=collection.records.filter(r=>!isResearchBranch(r)).map(r=>({id:r.id,recordKind:r.recordKind,name:r.title,canonicalSmiles:null,reactants:r.reactants,variableReactantIndices:r.variableReactantIndices,products:[r.product],rationale:r.rationale,uncertainty:r.uncertainties,origins:r.origins,disposition:'candidate',verification:{experiment:'not-tested'},evidence:r.origins.flatMap(o=>o.evidence.map(e=>({quote:e.quote,relation:'previously-linked; applicability-unverified',source:e.source||{kind:e.kind,title:e.title,text:e.quote}})))}));
 const resolved=await decorateScoringTargets(await resolveSchemeReactants(candidates)),grouped=new Map();
 for(const c of resolved){
  // Score one substrate per fixed background. Product alternatives remain attached,
  // rather than occupying several recommendation slots for the same substrate.
  const key=c.scoringTarget.status==='resolved'?`SUB-${hash([c.canonicalSmiles,c.scoringTarget.contextKey])}`:c.id,previous=grouped.get(key);
  const recordIds=c.sourceCandidateIds||[c.id];
  if(previous){previous.recordIds=unique([...previous.recordIds,...recordIds]);previous.sourceCandidateIds=previous.recordIds;previous.origins.push(...c.origins);previous.evidence.push(...c.evidence);previous.uncertainty=unique([...previous.uncertainty,...c.uncertainty]);previous.products=[...new Map([...previous.products,...c.products].map(p=>[molKey(p)||hash(p),p])).values()];}
  else grouped.set(key,{...c,id:key,recordIds,sourceCandidateIds:recordIds});
 }
 return [...grouped.values()].map(c=>({...c,selectable:c.scoringTarget.status==='resolved'&&!!c.canonicalSmiles,relatedBranches:collection.researchBranches.filter(b=>b.contextLink.status==='linked'&&b.contextLink.targetRecordIds.some(id=>c.recordIds.includes(id))).map(branchContext)}));
}

export function collectionTable(collection){
 const columns=['推荐编号','可变底物（评分对象）','固定组分','全部反应物','反应物 SMILES','候选产物','产物 SMILES','结构状态','原有依据类型','不确定性','历史来源','记录类型','关联反应背景'];
 return {columns,rows:collection.records.flatMap((r,i)=>{const matches=(collection.scoringCandidates||[]).filter(c=>(c.recordIds||[c.id]).includes(r.id));return (matches.length?matches:[null]).map(target=>[`R${i+1}`,isResearchBranch(r)?'不作为独立底物评分':target?.scoringTarget?.status==='resolved'?target.name:'待明确',target?.scoringTarget?.fixedReactants.map(m=>m.name).join(' + ')||'',r.reactants.map(m=>m.name).join(' + '),r.reactants.map(m=>m.canonicalSmiles||m.smiles).join(' + '),r.product.name,r.product.canonicalSmiles||r.product.smiles,r.structureStatus,unique(r.origins.map(o=>o.basis)).join('; '),r.uncertainties.join('; '),r.origins.map(o=>`${o.jobId}/${o.candidateId}`).join('; '),r.recordKind==='mechanism'?'机理分支':r.recordKind==='control'?'对照设想':'底物推荐',r.contextLink?.label||'']);})};
}

// Fan out saved conditions/quantities to scoring views, keeping a server-derived
// identity for the original row so a shared baseline is purchased only once.
export function alignScoringRows(rows,candidates,{requirements=false}={}){
 return rows.flatMap((row,index)=>{
  const matches=candidates.filter(c=>c.id===row.candidateId||(c.sourceCandidateIds||[]).includes(row.candidateId));
  if(!matches.length)throw new Error('实验用量或条件与当前评分对象不匹配，请重新读取方案。');
  return matches.map(c=>({...row,candidateId:c.id,...(requirements?{source:{...row.source,scoringRowKey:row.source?.scoringRowKey||hash([row.candidateId,index,row.screeningId||''])}}:{sourceCandidateId:row.candidateId,sourceScreeningKey:hash([row.candidateId,index])})}));
 });
}
export function collectionCsv(collection){
 const {columns,rows}=collectionTable(collection),escape=v=>'"'+String(v??'').replace(/^[\s]*[=+@\-]/,"'$&").replaceAll('"','""')+'"';
 return '\uFEFF'+[columns,...rows].map(row=>row.map(escape).join(',')).join('\r\n');
}
