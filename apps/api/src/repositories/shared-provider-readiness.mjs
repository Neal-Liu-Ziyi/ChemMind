import {query} from './database.mjs';
// Provider connectivity is a host capability. Expose only its readiness bit;
// evaluation contents, research runs, prompts and sources stay in their workspace.
export async function hasSharedProviderReadiness({profileId,profileVersion=2,baseUrl,model,kind='general-llm'}){
 if(!process.env.AUTO_R_WORKSPACE_SCHEMA||process.env.AUTO_R_WORKSPACE_SCHEMA==='public')return false;
 if(kind==='chemistry'){
  const result=await query(`SELECT EXISTS(SELECT 1 FROM public.agent_chemistry_model_evaluation_sets
   WHERE profile_id=$1 AND profile_version=$2 AND status='passed'
   AND held_out_case_count>=2 AND invalid_prediction_count=0) AS ready`,[profileId,profileVersion]);
  return result.rows[0]?.ready===true;
 }
 const result=await query(`SELECT
  EXISTS(SELECT 1 FROM public.agent_model_provider_adapter_evaluations
   WHERE profile_id=$1 AND profile_version=$2 AND status='passed')
  OR EXISTS(SELECT 1 FROM public.retrieval_evaluation_runs evaluation
   JOIN public.agent_runs run ON run.id=evaluation.source_run_id
   WHERE evaluation.status='passed' AND run.model_provider_ref=$3 AND run.model_ref=$4) AS ready`,
 [profileId,profileVersion,baseUrl,model]);
 return result.rows[0]?.ready===true;
}
