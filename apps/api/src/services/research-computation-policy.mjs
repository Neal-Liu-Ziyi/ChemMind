import crypto from 'node:crypto';
import {scanForSensitiveData} from '@auto-r/agent';
export const COMPUTATION_VERSION='research-computation-v1';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const computationHash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const invalid=()=>{throw Object.assign(new Error('计算任务需要明确的方法、来源、输出要求和有效额度。'),{code:'COMPUTATION_INPUT_INVALID'});};
function validJson(value,depth=0,budget={nodes:0}){
 if(depth>40||++budget.nodes>20000)return false;
 if(value===null||typeof value==='string'||typeof value==='boolean')return true;
 if(typeof value==='number')return Number.isFinite(value);
 if(!value||typeof value!=='object'||!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype)return false;
 return Object.values(value).every(v=>validJson(v,depth+1,budget));
}
export function validateComputationDefinition(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['method','program','expectedOutput','limits'].includes(k)))invalid();
 if(typeof value.method!=='string'||!value.method.trim()||value.method.length>500||typeof value.program!=='string'||!value.program.trim()||value.program.length>16000||typeof value.expectedOutput!=='string'||!value.expectedOutput.trim()||value.expectedOutput.length>2000)invalid();
 const limits=value.limits;if(!limits||Object.keys(limits).some(k=>!['maxDurationMs','maxOutputBytes'].includes(k))||!Number.isInteger(limits.maxDurationMs)||limits.maxDurationMs<100||limits.maxDurationMs>30000||!Number.isInteger(limits.maxOutputBytes)||limits.maxOutputBytes<1024||limits.maxOutputBytes>100000||!scanForSensitiveData(value).safe)invalid();
 return structuredClone(value);
}
export function validateComputationRequest(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['version','projectId','method','program','sources','expectedOutput','limits'].includes(k)))invalid();
 if(typeof input.projectId!=='string'||!input.projectId.trim()||input.projectId.length>200)invalid();
 if(input.version!==COMPUTATION_VERSION||typeof input.method!=='string'||!input.method.trim()||input.method.length>500||typeof input.program!=='string'||!input.program.trim()||input.program.length>16000||typeof input.expectedOutput!=='string'||!input.expectedOutput.trim()||input.expectedOutput.length>2000)invalid();
 if(!Array.isArray(input.sources)||!input.sources.length||input.sources.length>20||new Set(input.sources.map(s=>s?.id)).size!==input.sources.length)invalid();
 for(const s of input.sources){if(!s||Object.keys(s).some(k=>!['id','version','hash','value'].includes(k))||typeof s.id!=='string'||!s.id||s.id.length>200||typeof s.version!=='string'||!s.version||s.version.length>200||!Object.hasOwn(s,'value')||!validJson(s.value)||s.hash!==computationHash(s.value))invalid();}
 const limits=input.limits;if(!limits||Object.keys(limits).some(k=>!['maxDurationMs','maxOutputBytes'].includes(k))||!Number.isInteger(limits.maxDurationMs)||limits.maxDurationMs<100||limits.maxDurationMs>30000||!Number.isInteger(limits.maxOutputBytes)||limits.maxOutputBytes<1024||limits.maxOutputBytes>100000)invalid();
 if(Buffer.byteLength(JSON.stringify(input))>150000||!scanForSensitiveData(input).safe)invalid();
 return structuredClone(input);
}
export function computationResult(request,stdout){
 const input=validateComputationRequest(request);if(Buffer.byteLength(stdout)>input.limits.maxOutputBytes)throw new Error('计算结果超过输出额度。');
 let output;try{output=JSON.parse(stdout);}catch{throw new Error('计算结果必须为有效 JSON。');}
 if(!output||Array.isArray(output)||typeof output!=='object'||!validJson(output))throw new Error('计算结果必须为有界且数值有限的 JSON 对象。');
 if(!scanForSensitiveData(output).safe)throw new Error('计算输出包含敏感内容，未发布。');
 return {version:COMPUTATION_VERSION,projectId:input.projectId,inputHash:computationHash(input),programHash:computationHash(input.program),method:input.method,expectedOutput:input.expectedOutput,sourceBindings:input.sources.map(({id,version,hash})=>({id,version,hash})),output,outputArtifact:{mediaType:'application/json',sha256:crypto.createHash('sha256').update(stdout).digest('hex'),bytes:Buffer.byteLength(stdout),text:stdout},authority:'derived-computation-only',formalRecordsWritten:false,scientificValidation:'not-assessed'};
}
