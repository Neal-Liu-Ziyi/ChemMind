import crypto from 'node:crypto';
import {compareMoleculeIdentity} from '@auto-r/chemistry';
import {prepareReactionCandidates} from './reaction-candidate-service.mjs';
import {digest} from './substrate-exploration-policy.mjs';
import {feedbackRows,feedbackFact} from './scheme-feedback-policy.mjs';

const str={type:'string'}, arr=(items,maxItems)=>({type:'array',items,maxItems});
const obj=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const choice=values=>({type:'string',enum:values});
const short=maxLength=>({type:'string',maxLength});
export const clip=(v,n=1000)=>typeof v==='string'?v.trim().slice(0,n):'';
const lines=(v,n=8)=>Array.isArray(v)?v.slice(0,n).map(x=>clip(x,600)).filter(Boolean):[];
const uid=prefix=>`${prefix}-${crypto.randomUUID()}`;
export const schemeTargetKey=contract=>digest({fixed:contract.fixedComponents,variable:contract.variableComponent,transformation:contract.transformation,goal:contract.goal,constraints:contract.constraints,excludedElements:contract.excludedElements,sourceScope:contract.sourceScope,documentIds:contract.documentIds,...(contract.representativeStructures?{representativeStructures:contract.representativeStructures}:{})});
export const schemeRequestSchema={anyOf:[{type:'null'},obj({
 action:choice(['start','revise','pause','resume','status','summarize']),intentQuote:str,
 mode:choice(['full','hypotheses','design']),screeningCount:{type:'integer',minimum:1,maximum:24},
 candidateRefs:arr(str,3),hypothesisRef:str,branchAction:choice(['none','pause','reopen']),
 focus:str,missingEssentials:arr(str,2),inputSource:choice(['conversation','exploration']),outputFormat:choice(['report','xlsx']),tableColumns:arr(str,30),
})]};
export const SCHEME_INSTRUCTIONS=`researchScheme creates a durable experiment plan: testable hypotheses, possible products, screening conditions, controls and a downloadable report/Excel workbook. It accepts either a matching substrate exploration or the chemistry already discussed in this conversation. Use it for an explicit request or a reply continuing a pending plan, not an ordinary condition explanation or 'can this molecule work?'. Do not ask for a separate form or mandatory exploration. Use C labels from researchSchemeContext.candidates or selectedSubstrate.id only when explicitly selected; leave candidateRefs=[] to choose representatives. Never silently select every molecule. Default screeningCount=12 (maximum initial-screening combinations), mode=full. Requests for multiple conditions should produce a justified factor matrix, not just one condition per substrate. mode=hypotheses only updates hypotheses/lessons; mode=design includes needed hypotheses then design. For revision preserve scope and supply the current change as focus; branchAction=pause/reopen only if explicitly requested. For report/status use summarize/status without new chemistry. Set outputFormat=xlsx for Excel, preserve it across clarification. tableColumns lists only fields the user explicitly requests; otherwise [] lets the workbook adapt to actual reactants/products/conditions. Copy intentQuote verbatim from the latest message. Ordinary discussion leaves researchScheme=null. Never represent drafts as approved experiments. Evidence absence is not a failed reaction. Do not silently change source scope or fixed components. Unknown conditions remain unknown unless explicitly proposed with rationale.`;

export const SCHEME_CONTINUATION_INSTRUCTIONS=`An experiment plan may also start directly from conversation; exploration is NOT a prerequisite. Use inputSource=conversation for recommended reactants or component classes supplied in conversation when no matching exploration exists; use exploration only when the request refers to that saved scope. Do not start a category exploration merely to satisfy an internal prerequisite. Only use BOTH tasks when the user actually asks for new substrate exploration as well as a plan. Resolve schemeConversation.pendingRequest together with the latest short supplement and set researchScheme for a continuation, copying intentQuote from the latest reply. Preserve outputFormat=xlsx across clarification. Excel requests require a real downloadable workbook, not a Markdown table. For exporting a saved plan use summarize with outputFormat=xlsx, without new exploration or generation. Do not carry a pending request across unrelated questions or cancellations. Do not repeat a question answered by history, recommendations or the latest message; missingEssentials is only for truly absent information, not missing task records.
Requests to recommend several concrete reaction conditions, a screening matrix, or conditions to run for known substrates are requests for researchScheme (mode=design), even without the words experiment plan or Excel. Distinguish these from conceptual questions about why a condition matters. Default to a maximum of 12 initial screening combinations unless the researcher specifies a number, up to 24. Recommend justified factor levels, compatible combinations and explicit common parameters, not a single guaranteed optimum. The matrix service handles completeness and one repair attempt; do not withhold the workflow merely because direct precedent or numerical parameters have not been supplied by the user.`;

export function schemeContext(scheme,exploration){
 if(!scheme&&!exploration)return null;
 const candidates=selectSchemeCandidates(exploration?.candidates||scheme?.result?.candidates||[]);
 return {id:scheme?.id,version:scheme?.version,status:scheme?.status,stage:scheme?.stage,
  options:scheme?.request?{mode:scheme.request.mode,screeningCount:scheme.request.screeningCount,selectedIds:scheme.request.selectedIds}:null,
  candidates:candidates.map((c,i)=>({ref:`C${i+1}`,id:c.id,name:c.name,smiles:c.canonicalSmiles,categoryIds:c.categoryIds})),
  hypotheses:(scheme?.result?.hypotheses||[]).map((h,i)=>({ref:`H${i+1}`,statement:h.statement,state:h.state,decision:h.decision,reason:h.reason})),
  feedbackRows:scheme?feedbackRows(scheme.result).map(r=>({ref:r.label,id:r.id,candidateId:r.candidateId,purpose:r.purpose})):[],
  experimentalFeedback:(scheme?.result?.feedback||[]).slice(-8).map(f=>({fact:feedbackFact(f),sourceCurrent:f.sourceState?.available!==false,boundary:f.input.boundary,nextAction:f.assessment.nextAction})),
  authority:'Provisional planning state; not current literature citations, approved experiments, or experimental results.'};
}
export function selectSchemeCandidates(observations,selectedIds=[]){
 const merged=new Map();
 for(const c of observations){
  if(c.disposition==='excluded'||c.verification?.structure!=='parsed')continue;
  const previous=merged.get(c.id);
  if(previous){previous.categoryIds=[...new Set([...previous.categoryIds,c.categoryId])];previous.evidence=[...new Map([...previous.evidence,...c.evidence||[]].map(e=>[digest([e.source.key,e.quote,e.relation]),e])).values()];}
  else merged.set(c.id,{...c,categoryIds:[c.categoryId],evidence:[...c.evidence||[]]});
 }
 const items=[...merged.values()];
 if(selectedIds.length){if(selectedIds.some(id=>!merged.has(id)))throw new Error('所选分子不属于本轮有效候选，请重新选择。');return selectedIds.map(id=>merged.get(id));}
 const ranked=items.sort((a,b)=>Number(b.evidence.some(e=>e.source.available!==false))-Number(a.evidence.some(e=>e.source.available!==false)));
 const diverse=[],rest=[];
 for(const c of ranked)(diverse.some(d=>d.scaffold?.key&&d.scaffold.key===c.scaffold?.key)?rest:diverse).push(c);
 return [...diverse,...rest].slice(0,12);
}
export function normalizeSchemeRequest(request,{message,context,selectedId,language='zh',userContext=[]}={}){
 if(!request||!clip(request.intentQuote)||!message.includes(request.intentQuote))throw new Error('研究方案未能对应本轮原话，请重试。');
 if(!['start','revise','pause','resume','status','summarize'].includes(request.action))throw new Error('未知研究方案操作。');
 const selected=(request.candidateRefs||[]).map(ref=>context?.candidates?.find(c=>c.ref===ref||c.id===ref)?.id||(ref===selectedId?ref:null));
 if(selected.some(id=>!id))throw new Error('分子指代不明确，请在任务卡中选中分子后重试。');
 const branch=clip(request.hypothesisRef,20),branchAction=request.branchAction||'none';
 if(branchAction!=='none'&&(!['pause','reopen'].includes(branchAction)||!context?.hypotheses?.some(h=>h.ref===branch)))throw new Error('请明确要暂停或重新评估的假设。');
 return {action:request.action,mode:['full','hypotheses','design'].includes(request.mode)?request.mode:'full',
  conditionDesign:'matrix-v1',conditionsPerSubstrate:Math.max(1,Math.min(24,Number.isInteger(request.conditionsPerSubstrate)?request.conditionsPerSubstrate:6)),
  screeningCount:Math.max(1,Math.min(24,Number.isInteger(request.screeningCount)?request.screeningCount:12)),
  selectedIds:[...new Set(selected.length?selected:selectedId?[selectedId]:[])],focus:clip(request.focus),
  hypothesisRef:branch,branchAction,missingEssentials:lines(request.missingEssentials,2),language,
  outputFormat:request.outputFormat==='xlsx'?'xlsx':'report',inputSource:request.inputSource==='conversation'?'conversation':'exploration',
  tableColumns:lines(request.tableColumns,30),
  userContext:[message,...userContext].map(x=>clip(x,4000)).filter(Boolean).slice(0,16)};
}

const evidenceSchema=arr(obj({sourceId:str,quote:str,relation:choice(['supporting','opposing','context']),interpretation:str}),5);
export const schemeQuerySchema={name:'research_scheme_queries_v1',schema:obj({queries:arr(str,3),purpose:str})};
export const schemeHypothesisSchema={name:'research_scheme_hypotheses_v1',schema:obj({
 summary:str,hypotheses:arr(obj({previousRef:str,statement:str,conditions:arr(str,6),candidateRefs:arr(str,3),
  prediction:str,alternative:str,discriminatingObservation:str,evidence:evidenceSchema,
  decision:choice(['continue','seek-evidence','pause','reassess']),reason:str,boundary:str}),6),
 lessons:arr(obj({candidateRefs:arr(str,3),fact:str,interpretation:str,boundary:str,nextAction:str,
  decision:choice(['continue','seek-evidence','pause','reassess']),evidence:evidenceSchema}),6),
 gaps:arr(str,8),
})};
export function bindSchemeEvidence(drafts,sources){
 return (drafts||[]).slice(0,5).flatMap(e=>{
  const source=sources.find(s=>s.id===e.sourceId),quote=clip(e.quote,1600);
  if(!source||source.available===false||quote.length<8||!source.text?.includes(quote))return [];
  return [{source:{...source,text:undefined,members:undefined},quote,
   relation:['supporting','opposing','context'].includes(e.relation)?e.relation:'context',
   interpretation:clip(e.interpretation),verification:'exact-quote-only; interpretation-unreviewed'}];
 });
}
export function prepareSchemeHypotheses(output,{sources,candidates,previous=[],request,runId}){
 const refs=new Map(candidates.map((c,i)=>[`C${i+1}`,c]));
 const bindings=values=>[...new Set((values||[]).map(r=>refs.get(r)?.id).filter(Boolean))];
 const used=new Set(),hypotheses=[];
 for(const draft of (output.hypotheses||[]).slice(0,6)){
  if(!clip(draft.statement)||!clip(draft.prediction)||!clip(draft.discriminatingObservation))continue;
  const old=(/^H\d+$/.test(draft.previousRef)?previous[Number(draft.previousRef.slice(1))-1]:null)||previous.find(h=>h.statement===clip(draft.statement));
  if(old&&used.has(old.id))continue;
  const evidence=bindSchemeEvidence(draft.evidence,sources),candidateIds=bindings(draft.candidateRefs);
  if(!candidateIds.length)continue;
  if(!old&&previous.length+hypotheses.filter(h=>!h.previousRunId).length>=12)continue;
  if(old)used.add(old.id);
  let decision=['continue','seek-evidence','pause','reassess'].includes(draft.decision)?draft.decision:'seek-evidence';
  let reason=clip(draft.reason),state=decision==='pause'?'paused':'open';
  const targeted=old&&request.hypothesisRef===`H${previous.indexOf(old)+1}`;
  if(targeted&&request.branchAction!=='none'){state=request.branchAction==='pause'?'paused':'open';decision=request.branchAction==='pause'?'pause':'reassess';reason=request.focus||request.userContext[0];}
  else if(old?.state==='paused'&&!evidence.some(e=>!(old.evidence||[]).some(o=>o.quote===e.quote&&o.source.key===e.source.key))){state='paused';decision='pause';reason=old.reason;}
  // No retrieved precedent is not evidence of impossibility. Pauses are workflow
  // decisions; no model-generated status can assert experimental rejection.
  hypotheses.push({id:old?.id||uid('SHYP'),revision:(old?.revision||0)+1,previousRunId:old?.runId||null,runId,
   statement:clip(draft.statement),conditions:lines(draft.conditions),candidateIds,prediction:clip(draft.prediction),
   alternative:clip(draft.alternative),discriminatingObservation:clip(draft.discriminatingObservation),evidence,
   decision,reason,boundary:clip(draft.boundary),state,basis:evidence.length?'source-linked-hypothesis':'unsupported-hypothesis',
   changeReason:old?request.focus||'根据本轮资料重新评估':'初次建立待检验主张',experimentalStatus:'not-tested'});
 }
 // Omitted branches retain history and paused state; model omission is not deletion.
 for(const old of previous){if(used.has(old.id))continue;const h={...old,runId,previousRunId:old.runId,revision:old.revision+1,changeReason:'本轮未重新评估，保留此前主张'};
  if(request.hypothesisRef===`H${previous.indexOf(old)+1}`&&request.branchAction!=='none'){h.state=request.branchAction==='pause'?'paused':'open';h.decision=request.branchAction==='pause'?'pause':'reassess';h.reason=request.focus||request.userContext[0];h.changeReason=h.reason;}hypotheses.push(h);}
 const lessons=(output.lessons||[]).slice(0,6).map(d=>{
  const evidence=bindSchemeEvidence(d.evidence,sources),candidateIds=bindings(d.candidateRefs);
  return {id:uid('LESSON'),runId,candidateIds,categoryIds:[...new Set(candidateIds.flatMap(id=>candidates.find(c=>c.id===id)?.categoryIds||[]))],
   fact:evidence.length?clip(d.fact):'',interpretation:clip(d.interpretation)||clip(d.fact),boundary:clip(d.boundary),nextAction:clip(d.nextAction),
   decision:['continue','seek-evidence','pause','reassess'].includes(d.decision)?d.decision:'seek-evidence',evidence,
   factStatus:evidence.length?'quoted-report; attribution-unreviewed':'no-supported-fact',experimentalStatus:'not-tested'};
 }).filter(l=>l.candidateIds.length&&l.boundary&&l.nextAction);
 return {summary:clip(output.summary,1800),hypotheses,lessons,gaps:lines(output.gaps),authority:'planning-draft'};
}

const molecule=obj({name:str,smiles:str});
export const schemeDesignSchema={name:'research_scheme_design_frame_v1',schema:obj({
 modelReactions:arr(obj({candidateRef:str,selectionReason:str}),3),
 products:arr(obj({candidateRef:str,title:str,reactants:arr(molecule,4),product:molecule,rationale:str,
  reactionSites:arr(str,4),competingPathway:str,uncertainties:arr(str,6),evidence:evidenceSchema}),6),
 controls:arr(obj({candidateRef:str,hypothesisRefs:arr(str,4),purpose:str,change:str,expectedObservation:str,alternativeObservation:str,interpretation:str,limitations:arr(str,4),evidence:evidenceSchema}),5),
 gaps:arr(str,8),
})};
export const CONDITION_FIELDS=[
 ['amount','用量'],['equivalents','当量'],['catalyst','催化剂'],['additives','添加剂'],['solvent','溶剂'],['concentration','浓度'],
 ['light','光照'],['temperature','温度'],['time','时间'],['atmosphere','气氛'],['workup','后处理'],['measurement','检测方法'],
 ['catalystEquivalents','催化剂当量'],['ligand','配体'],['ligandEquivalents','配体当量'],['base','碱'],['baseEquivalents','碱当量'],['solventVolume','溶剂体积'],
 ['substrate1Equivalents','第 1 个反应物当量'],['substrate2Equivalents','第 2 个反应物当量'],['substrate3Equivalents','第 3 个反应物当量'],
 ['substrate4Equivalents','第 4 个反应物当量'],['wavelength','光源波长'],['lightPower','光源功率'],['lightGeometry','光照几何／距离'],
];
export const schemeScreeningSchema={name:'research_scheme_screening_v1',schema:obj({
 rows:arr(obj({candidateRef:str,hypothesisRefs:arr(str,4),purpose:short(180),difference:short(180),
  parameters:arr(obj({field:short(80),value:short(350),unit:short(60),
   basis:choice(['reported','researcher','transfer-proposal','unknown']),sourceId:str,quote:short(1200),rationale:short(180)}),30),
  constraints:arr(obj({constraint:str,status:choice(['satisfied','conflict','unknown']),reason:short(180)}),12),
  prerequisites:arr(short(180),8)}),3),
})};
export function checkSchemeConstraint(constraint,parameters,modelCheck){
 const limit=/(?:温度|temperature)[\s\S]{0,25}?(?:不超过|不得超过|最高|至多|<=|≤|at most|not (?:above|exceed)|maximum)\s*(-?\d+(?:\.\d+)?)\s*(?:°\s*C|℃|C\b)/i.exec(constraint);
 if(limit){
  const p=parameters.temperature,match=/^(-?\d+(?:\.\d+)?)\s*(?:°\s*C|℃|C)?$/.exec(p?.value||'');
  if(p?.basis!=='unknown'&&match&&/^(?:°\s*C|℃|C)$/i.test(p.unit||'')){
   const ok=Number(match[1])<=Number(limit[1]);return {constraint,status:ok?'satisfied':'conflict',reason:`${match[1]} °C ${ok?'未超过':'超过'} ${limit[1]} °C 上限`,authority:'numeric-bound-check'};
  }
  return {constraint,status:'unknown',reason:'尚无可比较的摄氏温度数值',authority:'numeric-bound-check'};
 }
 return {constraint,status:['satisfied','conflict','unknown'].includes(modelCheck?.status)?modelCheck.status:'unknown',reason:clip(modelCheck?.reason)||'需要科研人员核对',authority:'model-assessment-unreviewed'};
}
export async function prepareSchemeDesign(output,{candidates,hypotheses,sources,contract}){
 const candidate=ref=>/^C\d+$/.test(ref)?candidates[Number(ref.slice(1))-1]:null;
 const hypothesisIds=(refs,candidateId)=>(refs||[]).map(ref=>/^H\d+$/.test(ref)?hypotheses[Number(ref.slice(1))-1]:null).filter(h=>h&&h.state!=='paused'&&h.candidateIds.includes(candidateId)).map(h=>h.id);
 const modelReactions=[...new Map((output.modelReactions||[]).flatMap(m=>{const c=candidate(m.candidateRef);return c?[[c.id,{candidateId:c.id,selectionReason:clip(m.selectionReason)}]]:[];})).values()].slice(0,3);
 const products=[];
 for(const p of (output.products||[]).slice(0,6)){
  const c=candidate(p.candidateRef);if(!c||!modelReactions.some(m=>m.candidateId===c.id))continue;
  const evidence=bindSchemeEvidence(p.evidence,sources);
  const [structure]=await prepareReactionCandidates([{...p,basis:'hypothesis',evidence:[],validationPlan:[],missingInformation:[]}],[]);
  const matches=await Promise.all(structure.reactants.map(m=>compareMoleculeIdentity(m.canonicalSmiles||m.smiles,c.canonicalSmiles).catch(()=>({exact:false}))));
  const warnings=[...structure.warnings];
  const expected=c.reactants?.map(m=>m.canonicalSmiles).sort();
  const actual=structure.reactants.map(m=>m.canonicalSmiles).sort();
  const componentsMatch=!expected||JSON.stringify(expected)===JSON.stringify(actual);
  // Conversation schemes identify a complete reactant combination, not an
  // arbitrary first-reactant anchor. Exploration schemes still match the chosen molecule.
  const selectedPresent=expected?.length?componentsMatch&&expected.every(Boolean):matches.some(m=>m.exact);
  if(!componentsMatch)warnings.push('反应物组合与对话中选择的代表性底物不一致，产物方案不可用。');
  if(expected&&componentsMatch)structure.reactants=c.reactants.map(m=>structure.reactants.find(r=>r.canonicalSmiles===m.canonicalSmiles));
  if(!selectedPresent)warnings.push('反应物未包含选中的具体底物，不能作为该底物的可用产物方案。');
  // Fixed components are often names/images. Never declare model-transcribed
  // reactants verified merely because their proposed SMILES can be parsed.
  const fixedIdentity='requires-researcher-review';
  products.push({...structure,id:uid('SPROD'),candidateId:c.id,idempotentKey:digest([c.id,p.product,p.reactionSites]),
   evidence,reactionSites:lines(p.reactionSites),competingPathway:clip(p.competingPathway),warnings,
   fixedIdentity,usable:componentsMatch&&selectedPresent&&structure.structureStatus==='validated'&&structure.sourceAudit?.status!=='missing-element-source',
   basis:evidence.length?'source-linked-hypothesis':'hypothesis',authority:'predicted-product; not-observed'});
 }
 const controls=(output.controls||[]).slice(0,5).flatMap(d=>{
  const c=candidate(d.candidateRef),ids=hypothesisIds(d.hypothesisRefs,c?.id);
  if(!c||!ids.length||!modelReactions.some(m=>m.candidateId===c.id)||!clip(d.purpose)||!clip(d.change)||!clip(d.expectedObservation)||!clip(d.alternativeObservation)||!clip(d.interpretation))return [];
  return [{id:uid('SCTRL'),candidateId:c.id,hypothesisIds:ids,purpose:clip(d.purpose),change:clip(d.change),expectedObservation:clip(d.expectedObservation),alternativeObservation:clip(d.alternativeObservation),interpretation:clip(d.interpretation),limitations:lines(d.limitations),evidence:bindSchemeEvidence(d.evidence,sources),status:'draft',executionAuthority:'researcher-only'}];
 });
 return {modelReactions,products,controls,gaps:lines(output.gaps),fixedComponents:contract.fixedComponents};
}
export function prepareScreeningRows(output,{sources,candidates,hypotheses,modelReactions,contract,request,offset=0}){
 return (output.rows||[]).slice(0,3).flatMap((row,i)=>{
  const c=/^C\d+$/.test(row.candidateRef)?candidates[Number(row.candidateRef.slice(1))-1]:null;
  const hypothesisIds=[...new Set((row.hypothesisRefs||[]).map(ref=>/^H\d+$/.test(ref)?hypotheses[Number(ref.slice(1))-1]:null).filter(h=>h&&h.state!=='paused'&&h.candidateIds.includes(c?.id)).map(h=>h.id))];
  if(!c||!modelReactions.some(m=>m.candidateId===c.id)||!hypothesisIds.length||!clip(row.purpose)||!clip(row.difference))return [];
  const warnings=[],parameters=Object.create(null);
  const core=['amount','equivalents','solvent','temperature','time','workup','measurement'];
  const requested=[...new Set((row.parameters||[]).map(p=>clip(p.field,80)).filter(f=>f&&!['__proto__','constructor','prototype'].includes(f)))].slice(0,30);
  const fields=[...new Set([...core,...requested])].map(f=>[f,CONDITION_FIELDS.find(([key])=>key===f)?.[1]||f]);
  for(const [field,label] of fields){
   const p=(row.parameters||[]).find(p=>p.field===field)||{},value=clip(p.value,350),unit=clip(p.unit,60);
   let basis=['reported','researcher','transfer-proposal','unknown'].includes(p.basis)?p.basis:'unknown';
   const evidence=bindSchemeEvidence([{...p,relation:'context'}],sources)[0]||null;
   if(basis==='reported'&&evidence?.source.conditionRelevance?.applicability==='analogy-only'){
    basis='unknown';warnings.push(`${label}引文来自不同反应体系，不能作为当前反应的已报道条件；需明确迁移理由。`);
   }
   if(basis==='reported'&&(!evidence||evidence.source.kind!=='full-text'||!evidence.quote.includes(value)||unit&&!evidence.quote.includes(unit))){basis='unknown';warnings.push(`${label}缺少包含该参数的原文，保留为未知。`);}
   if(basis==='researcher'&&(!clip(p.quote)||!request.userContext.some(t=>t.includes(p.quote))||!p.quote.includes(value)||unit&&!p.quote.includes(unit))){basis='unknown';warnings.push(`${label}未匹配用户原话，保留为未知。`);}
   if(!value||basis==='transfer-proposal'&&!clip(p.rationale))basis='unknown';
   parameters[field]={value:basis==='unknown'?'':value,unit:basis==='unknown'?'':unit,basis,
    rationale:clip(p.rationale),evidence:basis==='reported'||basis==='transfer-proposal'?evidence:null,userQuote:basis==='researcher'?clip(p.quote):null};
  }
  const arity=c.reactants?.length||contract.componentCount||(contract.fixedComponents?.length||0)+1;
  if(parameters.equivalents.basis==='unknown'&&arity>0&&Array.from({length:arity},(_,i)=>parameters[`substrate${i+1}Equivalents`]).every(p=>p&&p.basis!=='unknown'))delete parameters.equivalents;
  const checks=contract.constraints.map(constraint=>checkSchemeConstraint(constraint,parameters,(row.constraints||[]).find(c=>c.constraint===constraint)));
  const unknown=fields.filter(([key])=>parameters[key]?.basis==='unknown').map(([,label])=>label);
  const prerequisites=[...lines(row.prerequisites),...unknown.map(label=>`明确${label}`),...checks.filter(c=>c.status!=='satisfied').map(c=>`${c.status==='conflict'?'解决冲突':'核对约束'}：${c.constraint}`)];
  return [{id:uid('SCREEN'),label:`R${offset+i+1}`,candidateId:c.id,hypothesisIds,purpose:clip(row.purpose),difference:clip(row.difference),parameters,constraintChecks:checks,prerequisites:[...new Set(prerequisites)],warnings,
   status:prerequisites.length?'awaiting-input':'draft',executionAuthority:'researcher-only',approved:false}];
 });
}
