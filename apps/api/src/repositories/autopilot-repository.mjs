import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";
const makeId=(prefix)=>`${prefix}-${crypto.randomUUID()}`;const iso=(value)=>value==null?null:new Date(value).toISOString();
const mapPolicy=(row)=>({id:row.id,sequence:Number(row.sequence),version:Number(row.version),projectId:row.project_id,programId:row.program_id,researchBriefId:row.research_brief_id,researchBriefVersion:Number(row.research_brief_version),policyVersion:row.policy_version,...row.policy,policyHash:row.policy_hash,status:row.status,reason:row.reason,researcherConfirmed:row.researcher_confirmed,createdAt:iso(row.created_at)});
const mapDecision=(row)=>({id:row.id,sequence:Number(row.sequence),policyId:row.policy_id,policyVersion:Number(row.policy_version),policyHash:row.policy_hash,runId:row.run_id,projectId:row.project_id,researchBriefId:row.research_brief_id,researchBriefVersion:Number(row.research_brief_version),action:row.action,targetType:row.target_type,targetId:row.target_id,riskClass:row.risk_class,decision:row.decision,sideEffectLevel:row.side_effect_level,reasonCodes:row.reason_codes,contextHash:row.context_hash,decisionHash:row.decision_hash,createdAt:iso(row.created_at)});
export async function createProjectAutopilotPolicy(input){let stored;await withTransaction(async(client)=>{if(input.policy?.policyHash!==input.policyHash||input.policy?.projectId!==input.projectId||input.policy?.programId!==input.programId||input.policy?.researchBriefId!==input.researchBriefId||Number(input.policy?.researchBriefVersion)!==Number(input.researchBriefVersion))throw new Error("Autopilot Policy descriptor binding mismatch");const existing=await client.query("SELECT * FROM agent_project_autopilot_policies WHERE idempotency_key=$1",[input.idempotencyKey]);if(existing.rowCount){if(existing.rows[0].policy_hash!==input.policyHash)throw new Error("Autopilot Policy idempotency conflict");stored=existing.rows[0];return;}const authority=await client.query(`SELECT brief.project_id,project.program_id FROM research_brief_versions version JOIN research_briefs brief ON brief.id=version.brief_id JOIN projects project ON project.id=brief.project_id WHERE version.brief_id=$1 AND version.version=$2 FOR SHARE`,[input.researchBriefId,input.researchBriefVersion]);if(!authority.rowCount||authority.rows[0].project_id!==input.projectId||authority.rows[0].program_id!==input.programId)throw new Error("Autopilot Policy Brief/Project/Program binding mismatch");const latest=await client.query("SELECT version FROM agent_project_autopilot_policies WHERE project_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE",[input.projectId]);const version=Number(latest.rows[0]?.version||0)+1;stored=(await client.query(`INSERT INTO agent_project_autopilot_policies(id,version,project_id,program_id,research_brief_id,research_brief_version,policy_version,policy,policy_hash,status,reason,researcher_confirmed,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,'active',$10,TRUE,$11) RETURNING *`,[makeId("APPOL"),version,input.projectId,input.programId,input.researchBriefId,input.researchBriefVersion,input.policyVersion,JSON.stringify(input.policy),input.policyHash,input.reason,input.idempotencyKey])).rows[0];});return mapPolicy(stored);}
export async function getProjectAutopilotPolicy(projectId,binding={}){const exact=Boolean(binding.researchBriefId&&binding.researchBriefVersion);const result=exact?await query("SELECT * FROM agent_project_autopilot_policies WHERE project_id=$1 AND research_brief_id=$2 AND research_brief_version=$3 ORDER BY sequence DESC LIMIT 1",[projectId,binding.researchBriefId,binding.researchBriefVersion]):await query("SELECT * FROM agent_project_autopilot_policies WHERE project_id=$1 ORDER BY sequence DESC LIMIT 1",[projectId]);return result.rowCount?mapPolicy(result.rows[0]):null;}
export async function getAutopilotPolicy(id,version){const result=await query("SELECT * FROM agent_project_autopilot_policies WHERE id=$1 AND version=$2",[id,version]);if(!result.rowCount)throw new Error("Autopilot Policy not found");return mapPolicy(result.rows[0]);}
export async function getAutopilotDecision(id){const result=await query("SELECT * FROM agent_autopilot_decisions WHERE id=$1",[id]);if(!result.rowCount)throw new Error("Autopilot Decision not found");return mapDecision(result.rows[0]);}
export async function recordAutopilotDecision(input) {
  let stored;
  await withTransaction(async (client) => {
    const policy = await client.query("SELECT * FROM agent_project_autopilot_policies WHERE id=$1 AND version=$2 FOR SHARE", [input.policyId, input.policyVersion]);
    if (!policy.rowCount) throw new Error("Autopilot Policy binding not found");
    const bound = policy.rows[0];
    if (bound.policy_hash !== input.policyHash || bound.project_id !== input.projectId || bound.research_brief_id !== input.researchBriefId || Number(bound.research_brief_version) !== Number(input.researchBriefVersion)) throw new Error("Autopilot Policy decision binding mismatch");
    const run = await client.query("SELECT project_id,research_brief_id,research_brief_version FROM agent_runs WHERE id=$1 FOR SHARE", [input.runId]);
    if (!run.rowCount) throw new Error("Autopilot Run binding not found");
    const runBound = run.rows[0];
    if (runBound.project_id !== bound.project_id || runBound.research_brief_id !== bound.research_brief_id || Number(runBound.research_brief_version) !== Number(bound.research_brief_version)) throw new Error("Autopilot Run and Policy binding mismatch");
    const result = await client.query(
      `INSERT INTO agent_autopilot_decisions(id,policy_id,policy_version,policy_hash,run_id,project_id,research_brief_id,research_brief_version,action,target_type,target_id,risk_class,decision,side_effect_level,reason_codes,context_hash,decision_hash,idempotency_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18)
       ON CONFLICT DO NOTHING RETURNING *`,
      [makeId("APD"), input.policyId, input.policyVersion, input.policyHash, input.runId, input.projectId, input.researchBriefId, input.researchBriefVersion, input.action, input.targetType, input.targetId, input.riskClass, input.decision, input.sideEffectLevel, JSON.stringify(input.reasonCodes), input.contextHash, input.decisionHash, input.idempotencyKey]
    );
    if (result.rowCount) {
      stored = result.rows[0];
      return;
    }
    const replay = await client.query(
      `SELECT * FROM agent_autopilot_decisions
       WHERE idempotency_key = $1 OR decision_hash = $2
       ORDER BY (idempotency_key = $1) DESC
       LIMIT 1`,
      [input.idempotencyKey, input.decisionHash]
    );
    const row = replay.rows[0];
    if (!row || row.decision_hash !== input.decisionHash || row.policy_id !== input.policyId || Number(row.policy_version) !== Number(input.policyVersion) || row.run_id !== input.runId) throw new Error("Autopilot Decision idempotency conflict");
    stored = row;
  });
  return mapDecision(stored);
}
export async function listRunAutopilotDecisions(runId){const result=await query("SELECT * FROM agent_autopilot_decisions WHERE run_id=$1 ORDER BY sequence",[runId]);return result.rows.map(mapDecision);}
