import { query, withTransaction } from './database.mjs';
import { saveResearchBriefInTransaction } from './research-brief-repository.mjs';
import { applyChatMemoryUpdates } from './research-project-memory-repository.mjs';
import { INTAKE_FIELDS,intakeMemoryUpdate,getIntakeGuidance } from './project-intake-policy.mjs';
import { scanForSensitiveData } from '@auto-r/agent';

async function context(client,projectId,writable=false) {
  const r=await client.query('SELECT p.id,p.name,p.program_id,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId]);
  if(!r.rowCount)throw new Error('Project not found');
  const p=r.rows[0];
  if(writable&&(p.mode==='public-sandbox'||p.status!=='active'||p.program_status!=='active'))throw new Error('Select an active research project');
  return p;
}
const lock=async(client,projectId)=>client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`chat-memory:${projectId}`]);
async function load(client,projectId) {
  const p=await context(client,projectId);
  const r=await client.query('SELECT * FROM research_project_intakes WHERE project_id=$1',[projectId]);
  if(r.rowCount)return {...r.rows[0],project:p};
  const brief=(await client.query('SELECT * FROM research_briefs WHERE project_id=$1',[projectId])).rows[0];
  const used=await client.query('SELECT EXISTS(SELECT 1 FROM research_chat_jobs WHERE project_id=$1) OR EXISTS(SELECT 1 FROM agent_conversation_messages WHERE project_id=$1) AS used',[projectId]);
  const fields={};
  if(brief){
    for(const [field,value] of Object.entries({question:brief.objective,objective:brief.objective,objects:brief.scope?.join('\n'),constraints:brief.exclusions?.join('\n'),successCriteria:brief.success_criteria?.join('\n'),researchMode:brief.research_mode}))if(value)fields[field]={value,basis:'user-stated',sourceRefs:[{kind:'research-brief',id:brief.id,quote:value}],updatedAt:brief.updated_at.toISOString()};
  }
  return {project:p,project_id:projectId,version:0,mode:used.rows[0].used||brief||p.mode==='public-sandbox'?'paused':'offered',fields,questions:[],brief_version:brief?.current_version||null,last_job_sequence:0};
}
function present(row) {
  return {projectId:row.project_id,version:row.version,mode:row.mode,fields:row.fields,questions:row.questions,guidance:getIntakeGuidance(row.fields),briefVersion:row.brief_version,syncNotice:row.sync_notice||null,canStart:['question','objective'].some(f=>!!row.fields[f]?.value&&row.fields[f].basis!=='unknown'),updatedAt:row.updated_at?.toISOString()||null};
}
export async function getProjectIntake(projectId) {return present(await load({query},projectId));}
export async function ensureProjectIntake(client,projectId) {
  const row=await load(client,projectId);
  await client.query(`INSERT INTO research_project_intakes(project_id,version,mode,fields,questions,brief_version) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6) ON CONFLICT(project_id) DO NOTHING`,[projectId,row.version,row.mode,JSON.stringify(row.fields),JSON.stringify(row.questions),row.brief_version]);
}
// A selected research direction starts a distinct project with a proposed brief.
// Reuse known context, but never relabel the parent's observations as child data.
export async function initializeBranchIntake(client,projectId,{parent,fields={},contract,memories=[],formalBrief,branch,runId,language='zh'}){
 const t=(en,zh)=>language==='en'?en:zh;
 const row=await load(client,projectId),ref={kind:'research-direction',id:runId,quote:branch.hypothesis};
 const entry=(value,basis='suggested')=>({value,basis:value?basis:'unknown',sourceRefs:[ref],updatedAt:new Date().toISOString()});
 for(const key of ['objects','conditions','constraints'])if(fields[key])row.fields[key]={...fields[key],sourceRefs:[...(fields[key].sourceRefs||[]),ref]};
 row.fields.question=entry(branch.hypothesis);
 row.fields.objective=entry(branch.hypothesis);
 row.fields.hypotheses=entry(`${branch.hypothesis}\n${t('Test: ','待验证：')}${branch.verification}\n${t('Alternative outcome: ','竞争结果：')}${branch.alternativeOutcome}`);
 row.fields.background=entry(`${t('Parent project: ','来源项目：')}${parent.name}\n${t('Parent background only; these are not measurements in this project.','以下内容为原项目背景，不是本项目的实测结果。')}\n${fields.background?.value||''}\n${t('Why now: ','提出原因：')}${branch.whyNow}\n${t('Compared with the parent route: ','与原路线比较：')}${branch.comparison}`);
 row.fields.objects=entry([fields.objects?.value,contract?.fixedComponents?.length?`${t('Fixed partners: ','固定组分：')}${contract.fixedComponents.join('；')}`:'',branch.thirdComponentRole?`${t('Proposed third partner role: ','拟探索第三组分角色：')}${branch.thirdComponentRole}`:''].filter(Boolean).join('\n'));
 if(branch.proposedScope){row.fields.objects=entry(`${t('Adopted branch scope: ','已采用分支范围：')}${branch.proposedScope.componentCount} components. Fixed partners (SMILES): ${branch.proposedScope.fixedComponents.join('; ')}. Variable partner: ${branch.proposedScope.variableComponent}. ${branch.thirdComponentRole||''}`);}
 const inheritedConstraints=[fields.constraints?.value,...parent.constraints||[],...parent.safety_constraints||[],...parent.stop_conditions||[],...contract?.constraints||[],...formalBrief?.exclusions||[],...formalBrief?.safety_boundaries||[],...memories.filter(m=>m.category==='constraint').map(m=>m.content),contract?.excludedElements?.length?`${t('Excluded elements: ','排除元素：')}${contract.excludedElements.join(', ')}`:''];
 row.fields.constraints=entry([...new Set(inheritedConstraints.filter(Boolean))].join('\n'),fields.constraints?.basis||'user-stated');
 if(branch.scopeChange&&branch.proposedScope)row.fields.constraints.value=`${t('The adopted branch explicitly changes the substrate component count to ','本次采用的分支明确将底物组分数调整为 ')}${branch.proposedScope.componentCount}. ${t('This replaces only the parent component-count scope. All inherited laboratory, safety, fixed-reagent and evidence constraints remain applicable. Parent scope for context:','仅替换父项目的组分数范围，其他实验、安全、固定试剂和证据约束继续适用。父项目范围仅供参考：')}\n${row.fields.constraints.value}`;
 row.fields.conditions||=entry('');
 row.fields.successCriteria=entry(`${t('Discriminating test: ','验证标准：')}${branch.verification}\n${t('Alternative outcome: ','另一种观察及解释：')}${branch.alternativeOutcome}`);
 row.fields.researchMode=entry(branch.kind==='mechanism'?'mechanism':branch.kind==='conditions'?'reaction-optimization':'reaction-discovery');
 row.version=1;row.mode='started';row.questions=[];
 await syncCanonical(client,row,{resourceLimits:formalBrief?.resource_limits,budgetNotes:formalBrief?.budget_notes||parent.budget_notes,safetyBoundaries:[...new Set([...parent.safety_constraints||[],...formalBrief?.safety_boundaries||[]])]});
 await persist(client,row,`Initialized from research direction ${runId}`);
}
export async function getProjectIntakeHistory(projectId) {
  await context({query},projectId);
  return {versions:(await query('SELECT version,mode,fields,reason,created_at FROM research_project_intake_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 100',[projectId])).rows};
}
async function persist(client,row,reason,jobId=null) {
  await client.query(`INSERT INTO research_project_intakes(project_id,version,mode,fields,questions,brief_version,sync_notice,last_job_sequence)
    VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8) ON CONFLICT(project_id) DO UPDATE SET version=EXCLUDED.version,mode=EXCLUDED.mode,fields=EXCLUDED.fields,questions=EXCLUDED.questions,brief_version=EXCLUDED.brief_version,sync_notice=EXCLUDED.sync_notice,last_job_sequence=EXCLUDED.last_job_sequence,updated_at=NOW()`,[row.project_id,row.version,row.mode,JSON.stringify(row.fields),JSON.stringify(row.questions),row.brief_version,row.sync_notice||null,row.last_job_sequence]);
  await client.query(`INSERT INTO research_project_intake_versions(project_id,version,mode,fields,questions,brief_version,reason,source_job_id) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8)`,[row.project_id,row.version,row.mode,JSON.stringify(row.fields),JSON.stringify(row.questions),row.brief_version,reason,jobId]);
}
async function syncCanonical(client,row,inherited={}) {
  const value=f=>row.fields[f]?.basis==='unknown'?'':row.fields[f]?.value||'';
  // The partial outline is retained before a mode/objective can form a canonical draft.
  if(!(value('question')||value('objective'))||!value('researchMode'))return;
  const pending=(await client.query(`SELECT EXISTS(SELECT 1 FROM agent_runs WHERE project_id=$1 AND status NOT IN ('completed','failed','cancelled')) AS active`,[row.project_id])).rows[0].active;
  if(pending){row.sync_notice='active-run';return;}
  const existing=(await client.query('SELECT resource_limits,budget_notes,safety_boundaries FROM research_briefs WHERE project_id=$1',[row.project_id])).rows[0];
  const scope=['question','objects','conditions','background','hypotheses'].flatMap(key=>value(key)?[`${key}${row.fields[key].basis==='suggested'?' (suggested)':''}: ${value(key)}`]:[]);
  const saved=await saveResearchBriefInTransaction(client,row.project_id,{
    title:row.project.name,researchMode:value('researchMode'),objective:value('objective')||value('question'),scope,
    exclusions:value('constraints')?[value('constraints')]:[],successCriteria:value('successCriteria')?[value('successCriteria')]:[],
    resourceLimits:inherited.resourceLimits||existing?.resource_limits||{maxLiteratureSources:30,maxAgentSteps:8,maxToolCalls:120,maxRuntimeMinutes:20},budgetNotes:inherited.budgetNotes||existing?.budget_notes||'System draft defaults; unspecified laboratory resources remain unknown.',
    safetyBoundaries:inherited.safetyBoundaries||existing?.safety_boundaries||[],approvedSources:[],requestedOutputs:['literature-review'],informationCutoff:new Date().toISOString(),approvalPolicy:'researcher-gated',status:'draft',researcherConfirmed:false,changeReason:'Updated from the shared chat research brief',
  },{actor:'harness',expectedVersion:row.brief_version||0,draftOnly:true});
  row.sync_notice=saved?null:'formal-brief-changed';
  if(saved){
    row.brief_version=saved.version;
    await client.query('UPDATE projects SET objective=$2,updated_at=NOW() WHERE id=$1',[row.project_id,value('objective')||value('question')]);
  }
}
async function syncMemory(client,row,keys,job=null) {
  const memories=(await client.query('SELECT DISTINCT ON (memory_id) * FROM research_project_memory_versions WHERE project_id=$1 ORDER BY memory_id,version DESC',[row.project_id])).rows;
  const updates=keys.flatMap(field=>{
    const entry=row.fields[field];if(!entry)return [];
    const old=memories.find(m=>m.source_refs.some(s=>s.kind==='project-brief-field'&&s.id===field));
    const memory=intakeMemoryUpdate(field,entry,old?{memoryId:old.memory_id,version:old.version}:null);
    if(!memory)return [];
    if(!job&&entry.basis==='user-stated')memory.evidenceType='user-confirmed';
    memory.sourceRefs=[...entry.sourceRefs,{kind:'project-brief-field',id:field,quote:entry.value}];
    return [memory];
  });
  // Manual edits have no Chat Job foreign key; model completion uses its exact Job.
  await applyChatMemoryUpdates(client,job||{id:null,projectId:row.project_id,sequence:Number.MAX_SAFE_INTEGER},updates);
}
export async function syncIntakeFromMemory(client,projectId,old,next) {
  const field=old?.sourceRefs.find(s=>s.kind==='project-brief-field')?.id;
  if(!field||!INTAKE_FIELDS.includes(field))return;
  const row=await load(client,projectId);
  if(!row.fields[field])return;
  const value=next.status==='retracted'?'':next.content.replace(/^[^：:]{1,16}[：:]\s*/,'');
  row.fields[field]={value,basis:next.status==='retracted'?'unknown':next.evidenceType==='hypothesis'?'suggested':'user-stated',sourceRefs:next.sourceRefs,updatedAt:new Date().toISOString()};
  row.version++;await syncCanonical(client,row);await persist(client,row,'Updated from project memory correction',next.sourceJobId);
}
export async function applyProjectIntakeResult(client,job,result) {
  if(!result.briefPatch)return {updated:false};
  await lock(client,job.projectId);
  const row=await load(client,job.projectId);
  await context(client,job.projectId,true);
  if(row.version!==result.briefPatch.expectedVersion||row.last_job_sequence>job.sequence)return {updated:false,conflict:true};
  const changed=[];
  for(const update of result.briefPatch.updates||[]){
    if(!INTAKE_FIELDS.includes(update.field))continue;
    const previous=row.fields[update.field];
    if(previous?.value===update.value&&previous?.basis===update.basis)continue;
    row.fields[update.field]={value:update.value,basis:update.basis,sourceRefs:update.sourceRefs,updatedAt:new Date().toISOString()};changed.push(update.field);
  }
  if(result.briefPatch.mode==='intake')row.mode='guided';
  if(result.briefPatch.mode==='research')row.mode='started';
  const english=job.language==='en'||job.language==='auto'&&!/\p{Script=Han}/u.test(job.message);
  row.questions=getIntakeGuidance(row.fields).questions.map(q=>q[english?0:1]);
  row.last_job_sequence=job.sequence;row.version++;
  if(changed.length){await syncCanonical(client,row);await syncMemory(client,row,changed,job);}
  await persist(client,row,'Updated from conversation',job.id);
  return {updated:true,version:row.version,briefVersion:row.brief_version,syncNotice:row.sync_notice,changedFields:changed,nextStage:getIntakeGuidance(row.fields).stageId};
}
export async function changeProjectIntake(projectId,input) {
  if(!scanForSensitiveData(input).safe)throw new Error('Remove credentials from the brief');
  return withTransaction(async client=>{
    await lock(client,projectId);await context(client,projectId,true);
    const row=await load(client,projectId);
    if(input.expectedVersion!==row.version)throw new Error('The brief changed. Refresh and review its latest version.');
    if(input.action==='guide')row.mode='guided';
    else if(input.action==='skip')row.mode='paused';
    else if(input.action==='defer-stage'){
      const guidance=getIntakeGuidance(row.fields);
      if(guidance.ready)throw new Error('The initial brief is already organized');
      if(input.stageId&&input.stageId!==guidance.stageId)throw new Error('The current stage changed. Refresh the brief.');
      const changed=[];
      for(const field of guidance.missingFields){
        row.fields[field]={value:'',basis:'unknown',sourceRefs:[{kind:'researcher-correction',id:`intake:${row.version+1}`,quote:'Researcher chose to leave this stage undecided and continue.'}],updatedAt:new Date().toISOString()};
        changed.push(field);
      }
      row.mode='guided';row.questions=[];
      await syncCanonical(client,row);await syncMemory(client,row,changed);
    }
    else if(input.action==='edit'){
      if(!INTAKE_FIELDS.includes(input.field)||typeof input.value!=='string'||input.value.length>1800)throw new Error('Invalid brief field');
      if(!['user-stated','suggested','unknown'].includes(input.basis))throw new Error('Invalid field status');
      if(input.basis==='suggested'&&!['hypotheses','researchMode'].includes(input.field))throw new Error('Only hypotheses and research mode can be suggestions');
      if(input.field==='researchMode'&&input.value&&!['reaction-optimization','reaction-discovery','mechanism'].includes(input.value))throw new Error('Invalid research mode');
      row.fields[input.field]={value:input.value.trim(),basis:input.value.trim()?input.basis:'unknown',sourceRefs:[{kind:'researcher-correction',id:`intake:${row.version+1}`,quote:input.value}],updatedAt:new Date().toISOString()};
      row.questions=[];
      await syncCanonical(client,row);await syncMemory(client,row,[input.field]);
    }else throw new Error('Unknown brief action');
    row.version++;await persist(client,row,input.reason||'Researcher updated project setup');
    return present(row);
  });
}
