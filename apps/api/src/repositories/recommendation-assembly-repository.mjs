import {randomUUID} from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {assertChatProject} from './research-chat-repository.mjs';
import {getReactionCollection} from './reaction-collection-repository.mjs';
import {assembleRecommendations} from '../services/recommendation-assembly.mjs';
import {priorityHash} from '../services/recommendation-policy.mjs';
import {markSubstrateEvidenceAvailability} from '../services/substrate-evidence-service.mjs';
import {createResearchScheme,latestResearchScheme} from './research-scheme-repository.mjs';
import {resolveSchemeReactants} from '../services/scheme-structure-resolution.mjs';
import {createSelectionLock,assertSelectionConfirmation} from '../services/recommendation-selection-lock.mjs';

const brief=row=>({id:row.id,createdAt:row.created_at,schemeId:row.scheme_id||null,...row.snapshot.result.assembly});
const withScheme=`SELECT a.*,s.id AS scheme_id FROM recommendation_assemblies a LEFT JOIN research_schemes s ON s.project_id=a.project_id AND s.request_key='assembly-plan:'||a.id`;
export async function listRecommendationAssemblies(projectId,anchorId,scope){
 await assertChatProject(projectId);
 return (await query(withScheme+' WHERE a.project_id=$1 AND a.anchor_id=$2 AND a.scope=$3 ORDER BY a.created_at DESC LIMIT 20',[projectId,anchorId,scope])).rows.map(brief);
}
export async function createRecommendationAssembly(projectId,anchorId,payload){
 await assertChatProject(projectId,undefined,true);
 const scope=payload.scope||'project',collection=await getReactionCollection(projectId,anchorId,{scope});
 if(payload.snapshotHash!==collection.snapshotHash)throw new Error('推荐清单已变化，请刷新清单并重新确认选择。');
 const requestKey=String(payload.requestKey||'');if(!requestKey||requestKey.length>180)throw new Error('缺少有效的请求编号。');
 const selectionHash=priorityHash({anchorId,scope,snapshotHash:collection.snapshotHash,selectedIds:payload.selectedIds});
 const old=(await query('SELECT * FROM recommendation_assemblies WHERE project_id=$1 AND request_key=$2',[projectId,requestKey])).rows[0];
 if(old){if(old.selection_hash!==selectionHash)throw new Error('请求编号已用于另一组选择，请重新提交。');return brief(old);}
 const schemes=(await query(`SELECT s.id,s.version,s.result FROM research_schemes s JOIN research_chat_jobs j ON j.id=s.origin_job_id AND j.project_id=s.project_id
  WHERE s.project_id=$1 AND s.status='completed' AND s.updated_at<=$2 AND j.sequence<=(SELECT sequence FROM research_chat_jobs WHERE id=$3 AND project_id=$1)
  ORDER BY s.version DESC`,[projectId,collection.cutoff,anchorId])).rows;
 const result=assembleRecommendations(collection,payload.selectedIds,schemes);
 // Resolve historical background before the researcher reviews the snapshot,
 // never silently add it after confirmation during condition generation.
 result.candidates=await resolveSchemeReactants(result.candidates);
 result.allCandidates=result.candidates;
 result.screenings=result.screenings.map(s=>({...s,reactants:structuredClone(result.candidates.find(c=>c.id===s.candidateId).reactants)}));
 result.selectionLock=createSelectionLock(result.candidates);
 const id=`ASSEMBLY-${randomUUID()}`,snapshot={id,projectId,version:1,status:'completed',stage:'complete',scopeCurrent:true,sourceWarnings:[],request:{screeningCount:result.screenings.length,tableColumns:[],language:collection.contract.language,assemblyOnly:true},result};
 return withTransaction(async client=>{
  await assertChatProject(projectId,client,true);
  if(!(await client.query("SELECT 1 FROM research_chat_jobs WHERE id=$1 AND project_id=$2 AND state='completed' AND NOT cancel_requested",[anchorId,projectId])).rowCount)throw new Error('请等待本轮对话完成后再整理推荐。');
  if(!(await client.query("SELECT 1 FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND g.status='active'",[projectId])).rowCount)throw new Error('研究计划已停用。');
  await client.query('INSERT INTO recommendation_assemblies(id,project_id,anchor_id,scope,request_key,selection_hash,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_id,request_key) DO NOTHING',[id,projectId,anchorId,scope,requestKey,selectionHash,snapshot]);
  const saved=(await client.query('SELECT * FROM recommendation_assemblies WHERE project_id=$1 AND request_key=$2',[projectId,requestKey])).rows[0];
  if(saved.selection_hash!==selectionHash)throw new Error('请求编号已用于另一组选择。');
  return brief(saved);
 });
}
export async function getRecommendationAssembly(projectId,id){
 await assertChatProject(projectId);
 const row=(await query(withScheme+' WHERE a.project_id=$1 AND a.id=$2',[projectId,id])).rows[0];
 if(!row)throw new Error('这份实验方案不属于当前项目。');
 const run={...row.snapshot,schemeId:row.scheme_id||null},items=[...run.result.candidates,...run.result.products,...run.result.screenings.flatMap(s=>Object.values(s.parameters).filter(p=>p.evidence))];
 await markSubstrateEvidenceAvailability(projectId,items.map(x=>x.evidence&&!Array.isArray(x.evidence)?{evidence:[x.evidence]}:x));
 if(items.some(x=>(Array.isArray(x.evidence)?x.evidence:[x.evidence]).some(e=>e?.source?.available===false)))run.sourceWarnings.push('部分历史来源已变化；相应条件仅作为待核对记录，不再视为当前依据。');
 return run;
}

export async function generateRecommendationAssembly(projectId,id,payload={}){
 await assertChatProject(projectId,undefined,true);
 const saved=await getRecommendationAssembly(projectId,id);
 assertSelectionConfirmation(saved.result.selectionLock,saved.result.candidates,payload.confirmationHash);
 const row=(await query('SELECT anchor_id FROM recommendation_assemblies WHERE project_id=$1 AND id=$2',[projectId,id])).rows[0];
 const anchor=(await query('SELECT message,online_allowed,source_mode FROM research_chat_jobs WHERE project_id=$1 AND id=$2',[projectId,row.anchor_id])).rows[0];
 const localOnly=!anchor.online_allowed||anchor.source_mode==='imported';
 const candidates=saved.result.candidates;
 const originIds=uniqueOriginIds(candidates);
 const origins=(await query("SELECT id,source_mode,online_allowed,result->'paperScope' AS paper_scope FROM research_chat_jobs WHERE project_id=$1 AND id=ANY($2)",[projectId,originIds])).rows;
 // Preserve explicit document restrictions from the original recommendations.
 const restrictions=origins.filter(o=>o.paper_scope?.mode==='selected'||o.paper_scope?.excludeDocumentIds?.length).map(o=>o.paper_scope.documentIds||[]);
 const documentIds=restrictions.length?restrictions.reduce((a,b)=>a.filter(id=>b.includes(id))):null;
 const contract={...saved.result.contract,goal:'为所选历史推荐底物形成实验方案、条件、候选产物及验证对照',sourceScope:localOnly?'project':'online',documentIds,inputKind:'selected-recommendations',excludedElements:[],fixedComponents:[],components:[],transformation:'围绕各条历史推荐的反应物和候选产物进行实验设计'};
 const conversationInput={contract,candidates,selectionSeed:saved.result,sourceJobIds:[...new Set([row.anchor_id,...candidates.flatMap(c=>(c.origins||[]).map(o=>o.jobId))])],conversationReactions:candidates.map(c=>({candidateId:c.id,reactants:c.reactants.map(m=>({name:m.name,smiles:m.canonicalSmiles||m.smiles||''})),selectionReason:'用户明确勾选的历史推荐，必须保留',basis:'previous-recommendation',uncertainty:'候选产物与反应尚未实验验证。'}))};
 const request={action:'start',mode:'full',selectionMode:'all-selected',recommendationAssemblyId:id,selectedIds:candidates.map(c=>c.id),screeningCount:candidates.length,focus:anchor.message,hypothesisRef:'',branchAction:'none',userContext:[anchor.message],language:contract.language||'zh',outputFormat:'xlsx',tableColumns:[],localOnly};
 Object.assign(request,{conditionDesign:'matrix-v1',conditionsPerSubstrate:6});
 const parent=await latestResearchScheme(projectId);
 const scheme=await createResearchScheme(projectId,{originJobId:row.anchor_id,requestKey:`assembly-plan:${id}`,conversationInput,request,parentId:parent?.id||null});
 return {schemeId:scheme.id,status:scheme.status};
}
const uniqueOriginIds=candidates=>[...new Set(candidates.flatMap(c=>(c.origins||[]).map(o=>o.jobId)).filter(Boolean))];
