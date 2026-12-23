import {query} from './database.mjs';
// Remote LLM and scholarly API credentials are strictly isolated per user workspace.
// Only local loopback deterministic chemistry evaluation readiness may be shared.
export async function hasSharedProviderReadiness({profileId,profileVersion=2,kind='general-llm'}){
 if(!process.env.AUTO_R_WORKSPACE_SCHEMA||process.env.AUTO_R_WORKSPACE_SCHEMA==='public')return false;
 if(kind==='chemistry'){
  const result=await query(`SELECT EXISTS(SELECT 1 FROM public.agent_chemistry_model_evaluation_sets
   WHERE profile_id=$1 AND profile_version=$2 AND status='passed'
   AND held_out_case_count>=2 AND invalid_prediction_count=0) AS ready`,[profileId,profileVersion]);
  return result.rows[0]?.ready===true;
 }
 return false;
}
