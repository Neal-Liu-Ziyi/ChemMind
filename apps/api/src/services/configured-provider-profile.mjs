import crypto from 'node:crypto';
import {defineModelProviderProfile} from '@auto-r/agent';
export const providerDigest=value=>`sha256:${crypto.createHash('sha256').update(String(value)).digest('hex')}`;
export function configuredProviderProfile(configured,evaluated=false){
 const suffix=crypto.createHash('sha256').update(`${configured.baseUrl}|${configured.model}`).digest('hex').slice(0,16);
 return defineModelProviderProfile({profileId:`configured-general-llm-${suffix}`,version:evaluated?3:configured.executionEnabled?2:1,providerKind:'general-llm',protocol:'openai-compatible-responses',modelRef:configured.model,deploymentStatus:configured.status==='configured'&&configured.executionEnabled?'available':'unavailable',evaluationStatus:evaluated?'limited':'unverified',capabilities:['structured-generation','literature-synthesis'],researchModes:['reaction-optimization','reaction-discovery','mechanism'],dataClasses:['model-context'],sideEffectLevels:['draft-only'],dataBoundary:'remote-approved-context',credentialRefType:configured.keySource,endpointHash:providerDigest(configured.baseUrl),fallbackGroup:'general-structured-generation',priority:100});
}
export const providerProbe={name:'provider_adapter_probe_v1',schema:{type:'object',additionalProperties:false,required:['probeId','status'],properties:{probeId:{type:'string',enum:['auto-r-provider-probe-v1']},status:{type:'string',enum:['ok']}}}};
