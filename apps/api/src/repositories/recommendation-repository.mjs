import {randomUUID,createHash} from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {assertChatProject} from './research-chat-repository.mjs';
import {getSubstrateExploration} from './substrate-exploration-repository.mjs';
import {getResearchScheme} from './research-scheme-repository.mjs';
import {normalizeLab,DEFAULT_LAB,normalizeQuote,normalizeRequirements,deriveSchemeRequirements} from '../services/procurement-policy.mjs';
import {priorityHash,validateWeights,candidateScopeHash,mergePriorityCandidates} from '../services/recommendation-policy.mjs';
import {validateSubstrateSources} from '../services/substrate-evidence-service.mjs';
import {getReactionCollection} from './reaction-collection-repository.mjs';
import {decorateScoringTargets,alignScoringRows} from '../services/reaction-candidate-collection.mjs';
import {recommendationRecordKind,isResearchBranch,branchContext,savedResearchBranches} from '../services/recommendation-record-context.mjs';
import {procurementTargets} from '../services/procurement-identity.mjs';
import {resolveSchemeReactants} from '../services/scheme-structure-resolution.mjs';
import {isFixedConditionScreen} from '../services/scheme-generation-context.mjs';
import {CONTINUOUS_VERSION,EQUAL_WEIGHTS} from '../services/recommendation-continuous.mjs';
const id=prefix=>`${prefix}-${randomUUID()}`;
async function assertWritable(projectId,client={query}){
 await assertChatProject(projectId,client,true);
 if(!(await client.query("SELECT 1 FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND g.status='active'",[projectId])).rowCount)throw new Error('研究计划已停用。');
}
export async function procurementSettings(projectId=null){
 if(projectId)await assertChatProject(projectId);
 const rows=(await query('SELECT * FROM procurement_preferences WHERE scope_key=ANY($1)',[['lab',...(projectId?[`project:${projectId}`]:[])]] )).rows;
 const lab=rows.find(r=>r.scope_key==='lab'),project=rows.find(r=>r.scope_key===`project:${projectId}`);
 return {settings:normalizeLab({...DEFAULT_LAB,...lab?.settings,...project?.settings}),labRevision:lab?.revision||0,projectRevision:project?.revision||0,inherited:!project};
}
export async function saveProcurementSettings(projectId,payload){
 if(projectId)await assertWritable(projectId);
 const settings=normalizeLab(payload.settings),key=projectId?`project:${projectId}`:'lab';
 return withTransaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);const old=(await c.query('SELECT revision FROM procurement_preferences WHERE scope_key=$1',[key])).rows[0];if((old?.revision||0)!==payload.expectedRevision)throw new Error('设置已被更新，请刷新后再保存。');
 if(projectId&&payload.inherit===true){await c.query('DELETE FROM procurement_preferences WHERE scope_key=$1',[key]);return {inherited:true};}
 await c.query('INSERT INTO procurement_preferences(scope_key,settings) VALUES($1,$2) ON CONFLICT(scope_key) DO UPDATE SET settings=$2,revision=procurement_preferences.revision+1,updated_at=NOW()',[key,settings]);return {settings};});
}
export async function listQuotes(projectId){await assertChatProject(projectId);return (await query('SELECT quote FROM procurement_quotes WHERE project_id=$1 AND NOT superseded ORDER BY created_at DESC',[projectId])).rows.map(r=>r.quote);}
export async function schemeWorkbookProcurement(projectId,schemeId){
 await assertChatProject(projectId);
 const [saved,quotes,preferences]=await Promise.all([
  query("SELECT id,result FROM recommendation_runs WHERE project_id=$1 AND origin_kind='scheme' AND origin_id=$2 AND status='completed' ORDER BY created_at DESC,id DESC LIMIT 1",[projectId,schemeId]),
  listQuotes(projectId),procurementSettings(projectId),
 ]);
 const run=saved.rows[0];
 return {quotes,settings:preferences.settings,online:run?.result?.online||[],requirements:run?.result?.requirements||[],runId:run?.id||null};
}
export async function saveQuotes(projectId,rows,{source={},replaceIds=[],sourceRecords=[]}={}){
 await assertWritable(projectId);if(!Array.isArray(rows)||rows.length>2000)throw new Error('报价记录过多。');
 const quotes=rows.map((r,i)=>normalizeQuote(r,{source:{...sourceRecords[i],...source,record:i+1,originalLocator:r.source?.sheet?{sheet:String(r.source.sheet).slice(0,120),row:Number(r.source.row)||null}:null}}));
 const stocks=quotes.filter(q=>q.kind==='inventory');if(new Set(stocks.map(q=>q.stockKey)).size!==stocks.length)throw new Error('同一规格出现多条库存，请合并数量，或为不同实物批次填写 lot 批次编号。');
 return withTransaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`quotes:${projectId}`]);
  if(replaceIds.length)await c.query('UPDATE procurement_quotes SET superseded=TRUE WHERE project_id=$1 AND id=ANY($2)',[projectId,replaceIds.map(v=>`${projectId}:${v}`)]);
  for(const q of quotes){
   if(q.kind==='inventory')await c.query("UPDATE procurement_quotes SET superseded=TRUE WHERE project_id=$1 AND quote->>'kind'='inventory' AND quote->>'stockKey'=$2 AND id<>$3",[projectId,q.stockKey,`${projectId}:${q.id}`]);
   await c.query('INSERT INTO procurement_quotes(id,project_id,quote) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET superseded=FALSE',[`${projectId}:${q.id}`,projectId,q]);
  }return quotes;
 });
}
export async function saveImport(projectId,filename,bytes,preview){await assertWritable(projectId);const key=id('QUOTEFILE');await query('INSERT INTO procurement_imports(id,project_id,filename,sha256,contents,preview) VALUES($1,$2,$3,$4,$5,$6)',[key,projectId,filename,createHash('sha256').update(bytes).digest('hex'),bytes,preview]);return {id:key,filename,...preview};}
export async function confirmImport(projectId,importId,rows){await assertChatProject(projectId);const r=(await query('SELECT id,filename,sha256,preview FROM procurement_imports WHERE id=$1 AND project_id=$2',[importId,projectId])).rows[0];if(!r)throw new Error('导入文件不属于当前项目。');return saveQuotes(projectId,rows.map(q=>({...q,status:'confirmed'})),{sourceRecords:rows.map(q=>(r.preview.rows||[]).find(original=>original.url&&original.url===q.url&&original.cas===q.cas&&original.sku===q.sku)?.source||{}),source:{kind:'researcher-confirmed-import',fileId:r.id,filename:r.filename,sha256:r.sha256,originalKind:r.preview.origin||'uploaded-file',reviewedAt:new Date().toISOString()}});}
export async function procurementImport(projectId,importId){await assertChatProject(projectId);const r=(await query('SELECT filename,contents FROM procurement_imports WHERE id=$1 AND project_id=$2',[importId,projectId])).rows[0];if(!r)throw new Error('原文件不属于当前项目。');return r;}
export async function loadOrigin(projectId,kind,originId){
 if(kind==='exploration'){const r=await getSubstrateExploration(projectId,originId);return {contract:r.contract,candidates:r.candidates,version:r.version,status:r.status,feedback:[]};}
 if(kind==='scheme'){
  const r=await getResearchScheme(projectId,originId);
  const original=(r.result.allCandidates||r.result.candidates||[]).map(c=>({...c,recordKind:recommendationRecordKind({...c,title:c.name,product:c.products?.[0]},(c.origins||[]).map(o=>o.message).join(' '))}));
  const branches=original.filter(isResearchBranch),excludedIds=new Set(branches.map(c=>c.id));
  const candidates=await decorateScoringTargets(await resolveSchemeReactants(original.filter(c=>!isResearchBranch(c))));
  return {contract:r.result.contract||{},candidates,researchBranches:savedResearchBranches({...r.result,researchBranches:[...(r.result.researchBranches||[]),...branches.map(c=>branchContext({...c,title:c.name,product:c.products?.[0]}))]}),version:r.version,status:r.status,screenings:alignScoringRows((r.result.screenings||[]).filter(s=>!excludedIds.has(s.candidateId)),candidates),hypotheses:r.result.hypotheses||[],feedback:r.result.feedback||[]};
 }
 if(kind==='conversation'){const r=await getReactionCollection(projectId,originId);return {contract:r.contract,candidates:r.scoringCandidates,version:r.version,status:'completed',feedback:[],collectionCoverage:{total:r.total,occurrenceCount:r.occurrenceCount,duplicateCount:r.duplicateCount}};}
 throw new Error('推荐来源类型无效。');
}
export async function enqueueRecommendation(projectId,kind,originId,payload={}){
 await assertWritable(projectId);const source=await loadOrigin(projectId,kind,originId);
 if(isFixedConditionScreen(source.contract))throw Object.assign(new Error('本方案固定全部底物、比较反应条件，不适用可变底物评分。请查看条件矩阵与实验条件总览；逐条件量化评分尚未提供。'),{statusCode:409,code:'CONDITION_SCREEN_NOT_SUBSTRATE_RANKING'});
 if(source.status!=='completed')throw new Error('请先等待候选或方案生成完成。');
 if(!source.candidates.length)throw new Error('当前范围还没有可评分的候选。');
 const preferences=await procurementSettings(projectId),settings=normalizeLab({...preferences.settings,...payload.settings});
 const key=String(payload.requestKey||id('request')).slice(0,180),runId=id('PRIORITY');
 const candidates=mergePriorityCandidates(source.candidates),quotes=await listQuotes(projectId),requirements=normalizeRequirements(payload.requirements?.length?alignScoringRows(payload.requirements,candidates,{requirements:true}):deriveSchemeRequirements(source,quotes),candidates.map(c=>c.id));
 if(payload.weights&&Object.entries(validateWeights(payload.weights)).some(([,v])=>Math.abs(v-1/6)>1e-8))throw new Error('新版六项评分采用等权平均，不接受非等权配置。');
 const input={...source,candidates,scopeHash:candidateScopeHash(source.candidates),preferences,settings,scoringVersion:CONTINUOUS_VERSION,weights:{...EQUAL_WEIGHTS},requirements,quotes,origin:{kind,id:originId,version:source.version},createdAt:new Date().toISOString(),mode:source.feedback?.length?'retrospective':'unclassified'};
 if(payload.localOnly)input.contract={...input.contract,sourceScope:'project'};
 input.previousObservations=(await query(`SELECT o.candidate_id,o.observation,f.id AS freeze_id FROM recommendation_observations o JOIN recommendation_freezes f ON f.id=o.freeze_id JOIN recommendation_runs r ON r.id=f.run_id WHERE r.project_id=$1 AND r.origin_kind=$2 AND r.origin_id=$3 ORDER BY o.created_at DESC LIMIT 100`,[projectId,kind,originId])).rows;
 if(input.previousObservations.length)input.mode='retrospective';
 const r=await query('INSERT INTO recommendation_runs(id,project_id,origin_kind,origin_id,request_key,input,max_calls) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_id,request_key) DO NOTHING RETURNING id,status',[runId,projectId,kind,originId,key,input,Math.max(3,Math.ceil(candidates.length/4)*3)+(settings.onlineQuotes?procurementTargets(requirements,candidates).length:0)]);return r.rows[0]||(await query('SELECT id,status FROM recommendation_runs WHERE project_id=$1 AND request_key=$2',[projectId,key])).rows[0];
}
export async function refreshRecommendationPrices(projectId,runId,payload={}){
 await assertWritable(projectId);const previous=await getRecommendation(projectId,runId);
 if(previous.status!=='completed')throw new Error('请等待当前评分完成，再更新报价。');
 const source=await loadOrigin(projectId,previous.origin_kind,previous.origin_id);
 if(source.status!=='completed'||source.version!==previous.input.origin.version||candidateScopeHash(source.candidates)!==previous.input.scopeHash||priorityHash(source.screenings||[])!==priorityHash(previous.input.screenings||[]))throw new Error('候选或实验方案已变化，请重新评估。');
 const checkpoint=structuredClone(previous.checkpoint);
 if(!checkpoint.batchPlan?.length||checkpoint.batchPlan.some(p=>!checkpoint.batches?.[p.key]?.completed))throw new Error('此旧版本缺少可复用评分检查点，请重新评估。');
 const preferences=await procurementSettings(projectId),quotes=await listQuotes(projectId),settings=preferences.settings;
 const requirements=normalizeRequirements(payload.requirements||previous.result.requirements||previous.input.requirements,previous.input.candidates.map(c=>c.id));
 const input={...previous.input,requirements,quotes,settings,preferences,priceRefreshOf:previous.id,createdAt:new Date().toISOString()};
 // Reusing old scientific scores cannot create a new prospective experiment.
 input.mode='retrospective';
 checkpoint.online=payload.retryMissing===true?(previous.result.online||[]).filter(o=>o.rows?.some(q=>Number(q.price)>0&&q.amount&&q.unit&&q.currency&&Number.isFinite(Date.parse(q.date))&&Date.parse(q.date)<=Date.now()&&Date.now()-Date.parse(q.date)<=90*86400000)):[];
 checkpoint.requirements=null;checkpoint.stage='prices';checkpoint.priceTotal=0;checkpoint.progress=null;
 const key=String(payload.requestKey||id('request')).slice(0,180),nextId=id('PRIORITY');
 const r=await query('INSERT INTO recommendation_runs(id,project_id,origin_kind,origin_id,request_key,input,checkpoint,max_calls) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(project_id,request_key) DO NOTHING RETURNING id,status',[nextId,projectId,previous.origin_kind,previous.origin_id,key,input,checkpoint,Math.max(1,procurementTargets(requirements,input.candidates).length)]);
 return r.rows[0]||(await query('SELECT id,status FROM recommendation_runs WHERE project_id=$1 AND request_key=$2',[projectId,key])).rows[0];
}
export async function recommendationHistory(projectId,kind,originId){await loadOrigin(projectId,kind,originId);return (await query('SELECT id,status,error,created_at,updated_at FROM recommendation_runs WHERE project_id=$1 AND origin_kind=$2 AND origin_id=$3 ORDER BY created_at DESC LIMIT 30',[projectId,kind,originId])).rows;}
export async function frozenRecommendationSnapshot(projectId,runId){await assertChatProject(projectId);return (await query('SELECT * FROM recommendation_freezes WHERE project_id=$1 AND run_id=$2',[projectId,runId])).rows[0]||null;}
export async function assertRecommendationCurrent(projectId,run){
 const origin=await loadOrigin(projectId,run.input.origin.kind,run.input.origin.id);
 if(origin.status!=='completed'||run.input.scopeHash!==candidateScopeHash(origin.candidates))throw new Error('评分对象、候选范围或来源已变化，请重新评估；历史图保留原对象和原分数，不会将旧分数改挂到新底物。');
 const sources=(run.result?.assessments||[]).flatMap(a=>a.dimensions.flatMap(d=>d.sources||[])).filter(s=>s.documentId);
 await validateSubstrateSources(projectId,sources);
 const prefs=await procurementSettings(projectId),saved=run.input.preferences;
 if(saved&&(prefs.projectRevision!==saved.projectRevision||prefs.inherited!==saved.inherited||prefs.inherited&&prefs.labRevision!==saved.labRevision))throw new Error('采购偏好已有更新；此图保留原预算与币种，请重新评估后用于新方案。');
 const quotes=await listQuotes(projectId);
 if(priorityHash(quotes.map(q=>q.id).sort())!==priorityHash(run.input.quotes.map(q=>q.id).sort()))throw new Error('库存或报价已有更新；历史费用保留，请重新评估。');
 return true;
}
export async function getRecommendation(projectId,runId){await assertChatProject(projectId);const r=(await query('SELECT * FROM recommendation_runs WHERE id=$1 AND project_id=$2',[runId,projectId])).rows[0];if(!r)throw new Error('评分不属于当前项目。');const freeze=(await query('SELECT id,recording_mode,created_at,snapshot_hash FROM recommendation_freezes WHERE run_id=$1',[runId])).rows[0];let current=true,sourceWarning=null;if(['completed','failed','paused'].includes(r.status))try{await assertRecommendationCurrent(projectId,r);}catch(e){current=false;sourceWarning=e.message;}return {...r,current,sourceWarning,lease_token:undefined,lease_until:undefined,freeze,observations:freeze?(await query('SELECT * FROM recommendation_observations WHERE freeze_id=$1 ORDER BY created_at',[freeze.id])).rows:[]};}
export async function claimRecommendation(){return withTransaction(async c=>{
 const r=(await c.query(`SELECT r.* FROM recommendation_runs r JOIN projects p ON p.id=r.project_id JOIN research_programs g ON g.id=p.program_id WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND (r.status='queued' OR r.status='running' AND r.lease_until<NOW()) ORDER BY r.created_at FOR UPDATE OF r SKIP LOCKED LIMIT 1`)).rows[0];if(!r)return null;
 const token=randomUUID();await c.query("UPDATE recommendation_runs SET status='running',lease_token=$2,lease_until=NOW()+INTERVAL '90 seconds' WHERE id=$1",[r.id,token]);return {...r,lease_token:token};});}
export async function heartbeatRecommendation(t){return !!(await query("UPDATE recommendation_runs r SET lease_until=NOW()+INTERVAL '90 seconds' WHERE r.id=$1 AND r.lease_token=$2 AND r.status='running' AND r.lease_until>NOW() AND EXISTS(SELECT 1 FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=r.project_id AND p.status='active' AND g.status='active') RETURNING r.id",[t.id,t.lease_token])).rowCount;}
export async function recommendationCheckpoint(t,checkpoint,{reserve=false,result=null,additionalCalls=0}={}){
 if(![0,3].includes(additionalCalls)||additionalCalls&&reserve)throw new Error('评分批次额度调整无效。');
 const r=await query(`UPDATE recommendation_runs r SET checkpoint=$3,used_calls=used_calls+$4,max_calls=max_calls+$7,result=COALESCE($5::jsonb,result),status=CASE WHEN $5::jsonb IS NULL THEN status ELSE 'completed' END,updated_at=NOW() WHERE r.id=$1 AND r.lease_token=$2 AND r.status='running' AND r.lease_until>NOW() AND (NOT $6 OR used_calls<max_calls) AND EXISTS(SELECT 1 FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=r.project_id AND p.status='active' AND g.status='active') RETURNING r.id`,[t.id,t.lease_token,checkpoint,reserve?1:0,result,reserve,additionalCalls]);if(!r.rowCount)throw new Error('评分任务已停止或调用额度已用完；已有结果已保留。');
}
export async function controlRecommendation(projectId,runId,action){
 await assertWritable(projectId);const run=await getRecommendation(projectId,runId);
 if(action==='resume'&&run.current===false)throw new Error(run.sourceWarning);
 if(!['pause','resume'].includes(action))throw new Error('未知操作。');
 const plan=run.checkpoint.batchPlan||Array.from({length:Math.ceil(run.input.candidates.length/4)},(_,i)=>({key:String(i*4)}));
 const remaining=plan.reduce((n,p)=>{const b=run.checkpoint.batches?.[p.key];return n+(b?.completed?0:Math.max(0,3-(b?.outputs||[]).filter(Boolean).length));},0)+(run.input.settings.onlineQuotes?Math.max(0,procurementTargets(run.checkpoint.requirements||run.input.requirements,run.input.candidates).length-(run.checkpoint.online||[]).length):0);
 // A failed provider attempt consumed a reservation but did not save an output.
 // Fund only the unfinished rounds, rather than making a resumed task run out
 // again just before its final batch.
 const updated=await query("UPDATE recommendation_runs SET status=$2,lease_token=NULL,lease_until=NULL,error=NULL,max_calls=CASE WHEN $2='queued' THEN GREATEST(max_calls,used_calls+$5) ELSE max_calls END WHERE id=$1 AND project_id=$3 AND status=ANY($4) RETURNING id",[runId,action==='pause'?'paused':'queued',projectId,action==='pause'?['queued','running']:['paused','failed'],remaining]);
 if(!updated.rowCount)throw new Error('任务状态已变化；完成的评分请创建新版本。');return {id:runId};
}
export async function failRecommendation(t,error,{release=false}={}){await query("UPDATE recommendation_runs SET status=$4,error=$3,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND status='running'",[t.id,t.lease_token,release?null:String(error.message).slice(0,800),release?'queued':'failed']);}
export async function freezeRecommendation(projectId,runId,payload){await assertWritable(projectId);const r=await getRecommendation(projectId,runId);if(r.status!=='completed')throw new Error('评分完成后才能冻结。');if(!r.current)throw new Error(r.sourceWarning);if(!['prospective','retrospective'].includes(payload.mode))throw new Error('请选择前瞻性或回顾性记录。');if(payload.mode==='prospective'&&(payload.confirmedNoOutcomes!==true||r.input.mode==='retrospective'))throw new Error('前瞻性冻结需要确认尚未观察本轮实验结果，且输入未含本轮反馈。');const snapshot={input:r.input,result:r.result,runId:r.id,cutoff:r.created_at,frozenAt:new Date().toISOString(),mode:payload.mode,prospectivityBasis:'researcher-declaration; external experiment history not independently verified'};await query('INSERT INTO recommendation_freezes(id,run_id,project_id,snapshot,snapshot_hash,recording_mode) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(run_id) DO NOTHING',[id('FREEZE'),runId,projectId,snapshot,priorityHash(snapshot),payload.mode]);return (await query('SELECT id,recording_mode,created_at,snapshot_hash FROM recommendation_freezes WHERE run_id=$1',[runId])).rows[0];}
export async function recordRecommendationObservation(projectId,runId,payload){
 await assertWritable(projectId);
 const r=await getRecommendation(projectId,runId);if(!r.freeze)throw new Error('请先冻结推荐，结果将独立追加。');
 if(!r.result.assessments.some(c=>c.candidateId===payload.candidateId))throw new Error('实验结果必须对应本轮候选。');
 if(!payload.experimentId||!payload.method||!payload.observedAt||!payload.conditions||!['measured','failed','not-detected','inconclusive'].includes(payload.status))throw new Error('请填写实验编号、条件、测量方法、时间和结果状态。');
 if(!Number.isFinite(Date.parse(payload.observedAt)))throw new Error('实验时间无效。');
 if(r.freeze.recording_mode==='prospective'&&Date.parse(payload.observedAt)<Date.parse(r.freeze.created_at))throw new Error('结果早于冻结时间，不能作为前瞻性验证。');
 if(payload.status==='measured'&&(typeof payload.value!=='number'||!Number.isFinite(payload.value)||!payload.unit))throw new Error('实测结果需要有限数值与单位。');
 if(Date.parse(payload.observedAt)>Date.now()+60000)throw new Error('不能将未来时间登记为已观察的实验。');
 if(payload.actualCost!=null&&(typeof payload.actualCost!=='number'||!Number.isFinite(payload.actualCost)||payload.actualCost<0))throw new Error('实际费用必须为非负数。');
 const observation=Object.fromEntries(['candidateId','experimentId','conditions','method','observedAt','status','value','unit','actualCost','costCurrency','informationLearned'].map(k=>[k,typeof payload[k]==='string'?payload[k].slice(0,4000):payload[k]??null]));observation.provenance='researcher-recorded; not independently verified';
 const observationId=`OBS-${priorityHash([r.freeze.id,observation])}`;await query('INSERT INTO recommendation_observations(id,freeze_id,candidate_id,observation) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING',[observationId,r.freeze.id,payload.candidateId,observation]);return observation;
}
