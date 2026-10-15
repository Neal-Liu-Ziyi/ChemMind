import {randomUUID} from 'node:crypto';
import {configuredProviderProfile,providerDigest} from './configured-provider-profile.mjs';
import {registerModelProviderProfile} from '../repositories/model-provider-registry-repository.mjs';
import {createModelProviderAdapterEvaluation} from '../repositories/model-provider-evaluation-repository.mjs';
export async function recordSettingsVerification(input,{register=registerModelProviderProfile,record=createModelProviderAdapterEvaluation}={}){
 const profile=configuredProviderProfile({...input,status:'configured',executionEnabled:true});
 await register(profile);
 const body={evaluatorVersion:'model-provider-adapter-evaluator-v1',profileId:profile.profileId,profileVersion:2,profileHash:profile.profileHash,protocol:profile.protocol,modelRef:profile.modelRef,endpointHash:profile.endpointHash,requestHash:input.requestHash,responseHash:input.responseHash,inputTokens:input.inputTokens??null,outputTokens:input.outputTokens??null,status:'passed'};
 const result=await record({...body,evaluationHash:providerDigest(JSON.stringify(body)),reason:'Settings connection check: the selected endpoint and model returned the required structured probe. No project content sent.',idempotencyKey:`settings-provider-check-${randomUUID()}`});
 return {evaluationId:result.evaluation.id};
}
