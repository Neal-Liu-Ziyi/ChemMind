import {priorityHash} from './recommendation-policy.mjs';
import {CONDITION_FIELDS} from './research-scheme-policy.mjs';

export const RECOMMENDATION_ASSEMBLY_INSTRUCTIONS='When the user asks to compile/list previously recommended substrates, conditions and products into a plan or Excel (including contextual follow-ups such as put these in a table), use candidateCollectionRequest action=select-for-scheme. This takes precedence over starting a new researchScheme for saved recommendations. The checklist covers saved structured recommendations across conversations in the current project only; the user controls the exact subset. Never reduce the requested list to 1-3 representatives. First save the selected list for review, then require confirmation of its variable substrates and fixed reactants before scheduling the full plan and scoring for exactly those entries. Use researchScheme directly for revised conditions or exporting an already saved scheme.';

const unique=values=>[...new Set(values.filter(Boolean))];
const identity=reactants=>reactants?.length&&reactants.every(m=>m.canonicalSmiles)?JSON.stringify(reactants.map(m=>m.canonicalSmiles).sort()):null;
const core=['amount','equivalents','solvent','temperature','time','workup','measurement'];
const labels=Object.fromEntries(CONDITION_FIELDS);
const unknown=()=>Object.fromEntries(core.map(key=>[key,{value:'',unit:'',basis:'unknown',rationale:'历史推荐尚未保存此条件，需补充或另行设计。',evidence:null}]));

export function isRecommendationPlanRequest(message=''){
 if(/不要|不用|取消|先别|为什么|如何|是否|新增推荐|推荐新|重新推荐|调整方案|修改方案|下载已有|导出已有|do not|cancel|why|how|new recommendation/i.test(message))return false;
 return /根据[\s\S]*推荐|推荐(?:的|过|底物|反应)|之前[\s\S]*推荐|候选(?:底物|反应)|recommended|previous.*candidate/i.test(message)&&/实验方案|实验计划|条件[\s\S]{0,40}产物|excel|xlsx|实验表|experiment.*plan/i.test(message)&&/列|整理|生成|汇总|给|写|做|list|prepare|make|generate|summari/i.test(message);
}

export function suggestedRecommendationIds(candidates,message=''){
 candidates=candidates.filter(c=>c.selectable!==false&&c.scoringTarget?.status==='resolved');
 if(/不要|不用|排除|除了|不选|except|exclude|without/i.test(message))return [];
 if(/全部|所有|全选|\ball\b/i.test(message))return candidates.map(c=>c.id);
 // Longest exact names first: 苯甲醇 must not implicitly select 甲醇 too.
 let remaining=message.toLowerCase();const names=new Set();
 for(const name of unique(candidates.filter(c=>c.scoringTarget?.status==='resolved').map(c=>c.name)).sort((a,b)=>b.length-a.length)){
  if(name.length>=2&&remaining.includes(name.toLowerCase())){names.add(name);remaining=remaining.split(name.toLowerCase()).join(' ');}
 }
 return candidates.filter(c=>names.has(c.name)).map(c=>c.id);
}

export function recommendationSelectionResult(job,collection){
 return {kind:'answer',answer:job.language==='en'?'Choose from the saved recommendations in this project below. Select all or individual substrates, save and review the fixed reactants, then confirm the list to generate conditions and scores. Each selected reaction will be researched; the completed plan includes conditions, proposed products, charts and Excel.':'下方列出当前项目截至此处保存的历史推荐。可全选或勾选底物，点击“保存并核对底物清单”，核对固定组分后点击“确认这份清单，生成条件与评分”。系统会逐项检索资料、核对和补充条件，保留固定组分和历史候选产物；完成后展示研究方案、评分图和 Excel。不会另挑少量代表底物，无法确定的信息会注明。',candidateCollection:{anchorId:job.id,total:collection.total,occurrenceCount:collection.occurrenceCount,scope:'project',purpose:'scheme-selection',requestMessage:job.message},citations:[],warnings:[],researchNotes:'',modelCalls:[]};
}

// Deterministic compilation: no model selects a smaller representative subset.
// Schemes must be supplied newest first, from the same project and cutoff.
export function assembleRecommendations(collection,selectedIds,schemes=[]){
 if(!Array.isArray(selectedIds)||!selectedIds.length||selectedIds.some(id=>typeof id!=='string'))throw new Error('请至少勾选一个推荐底物。');
 const ids=unique(selectedIds),byId=new Map(collection.scoringCandidates.map(c=>[c.id,c]));
 if(ids.some(id=>!byId.has(id)))throw new Error('所选底物不属于当前项目的这份推荐清单，请刷新后重新选择。');
 if(ids.some(id=>byId.get(id).selectable===false||byId.get(id).scoringTarget?.status!=='resolved'))throw new Error('所选条目尚未明确具体评分底物；请先核对底物身份。机理分支与对照不单独生成底物评分。');
 const candidates=ids.map(id=>structuredClone(byId.get(id))),products=[],screenings=[],coverage=[];
 for(const candidate of candidates){
  const records=collection.records.filter(r=>candidate.recordIds.includes(r.id));
  const key=identity(candidate.reactants),saved=[];
  for(const scheme of schemes){
   const matches=(scheme.result.allCandidates||scheme.result.candidates||[]).filter(c=>key&&identity(c.reactants)===key);
   const rows=(scheme.result.screenings||[]).filter(s=>matches.some(c=>c.id===s.candidateId));
   if(rows.length){saved.push(...rows.map(row=>({row,scheme,reactants:matches.find(c=>c.id===row.candidateId).reactants})));break;}
  }
  for(const record of records){
   const warnings=unique(record.origins.flatMap(o=>o.warnings||[]));
   const usable=record.structureStatus==='validated'&&!!record.product.canonicalSmiles&&!record.origins.some(o=>o.sourceAudit?.status==='missing-element-source');
   products.push({id:`AP-${priorityHash([candidate.id,record.id]).slice(0,24)}`,candidateId:candidate.id,recordId:record.id,title:record.product.name||'历史候选产物（待确认）',reactants:record.reactants,product:record.product,structureStatus:record.structureStatus,usable,authority:'saved-hypothesis; not-observed',rationale:record.rationale||'',reactionSites:[],competingPathway:'',uncertainties:record.uncertainties||[],warnings,evidence:record.origins.flatMap(o=>(o.evidence||[]).filter(e=>e.source).map(e=>({source:e.source,quote:e.quote,relation:'context'})))});
  }
  const missing=[];
  if(!saved.length)missing.push('未找到相同完整反应物组合的已保存实验条件；条件栏保留待确认。');
  if(records.some(r=>!r.product.canonicalSmiles))missing.push('部分候选产物结构待确认。');
  if(candidate.scoringTarget?.status!=='resolved')missing.push('可变底物与固定组分角色待明确，保留原反应组合。');
  for(const item of saved.length?saved:[null]){
   const original=item?.row,parameters=original?structuredClone(original.parameters||{}):unknown();
   for(const field of core)parameters[field]??=unknown()[field];
   const gaps=Object.entries(parameters).filter(([,p])=>p.value==null||p.value===''||p.basis==='unknown'||p.evidence?.source?.available===false).map(([key])=>labels[key]||key);
   if(gaps.length)missing.push(`条件缺项：${gaps.join('、')}`);
   screenings.push({id:`ASSEMBLED-ROW-${screenings.length+1}`,label:`R${screenings.length+1}`,candidateId:candidate.id,reactants:structuredClone(item?.reactants||candidate.reactants),hypothesisIds:[],purpose:original?.purpose||'整理所选历史推荐，供实验人员核对',difference:`所选底物：${candidate.name}；固定组分：${candidate.scoringTarget?.fixedReactants?.map(m=>m.name).join(' + ')||'待明确'}`,parameters,constraintChecks:original?.constraintChecks||[],prerequisites:unique([...(original?.prerequisites||[]),...missing,...(original?['沿用历史同一反应物组合的方案条件，需核对当前目标与候选产物的适用性。']:[])]),warnings:original?.warnings||[],assemblySource:item?{schemeId:item.scheme.id,schemeVersion:item.scheme.version,screeningId:original.id,label:original.label}:null});
  }
  coverage.push({candidateId:candidate.id,name:candidate.name,recordIds:records.map(r=>r.id),rowCount:screenings.filter(s=>s.candidateId===candidate.id).length,conditionSource:saved[0]?.scheme.id||null,missing:unique(missing)});
 }
 const researchBranches=[...new Map(candidates.flatMap(c=>c.relatedBranches||[]).map(b=>[b.recordId,b])).values()];
 return {contract:{...collection.contract,goal:'当前项目所选历史推荐实验方案',inputKind:'recommendation-assembly'},candidates,allCandidates:candidates,products,screenings,researchBranches,hypotheses:[],lessons:[],controls:[],modelReactions:candidates.map(c=>({candidateId:c.id,selectionReason:'研究人员在历史推荐清单中明确勾选'})),coverage:[],gaps:unique(coverage.flatMap(c=>c.missing)),authority:'compiled-planning-draft',approved:false,modelCalls:[],assembly:{version:'recommendation-assembly-v1',scope:collection.scope,cutoff:collection.cutoff,snapshotHash:collection.snapshotHash,selectedIds:ids,selectedCount:ids.length,coveredCount:coverage.length,items:coverage},summary:`已整理 ${coverage.length}/${ids.length} 个所选推荐，共 ${screenings.length} 行。仅沿用已保存信息，缺失条件和产物标为待确认。`};
}
