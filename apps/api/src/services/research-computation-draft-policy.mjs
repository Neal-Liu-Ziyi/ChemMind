import {spawn} from 'node:child_process';
import {DEFAULT_PYTHON_EXECUTABLE,scanForSensitiveData} from '@auto-r/agent';
import {validateComputationDefinition} from './research-computation-policy.mjs';
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const COMPUTATION_DRAFT_POLICY_VERSION='computation-draft-v1';
export const computationDraftSchema={name:'research_computation_draft_v1',schema:object({status:{type:'string',enum:['draft','needs-input']},method:{type:'string',maxLength:500},program:{type:'string',maxLength:16000},expectedOutput:{type:'string',maxLength:2000},limits:object({maxDurationMs:{type:'integer',minimum:100,maximum:30000},maxOutputBytes:{type:'integer',minimum:1024,maximum:100000}}),missingInputs:{type:'array',maxItems:8,items:{type:'string',maxLength:500}},explanation:{type:'string',maxLength:2000}})};
export function validateComputationDraft(output){
 if(!output||!['draft','needs-input'].includes(output.status)||typeof output.explanation!=='string'||output.explanation.length>2000||!Array.isArray(output.missingInputs)||output.missingInputs.length>8||output.missingInputs.some(v=>typeof v!=='string'||!v.trim()||v.length>500)||!scanForSensitiveData(output).safe)throw new Error('生成的计算草稿格式无效。');
 if(output.status==='needs-input'){if(!output.missingInputs.length)throw new Error('模型未说明缺少哪些输入。');return {definition:null,missingInputs:output.missingInputs,explanation:output.explanation};}
 if(output.missingInputs.length)throw new Error('输入仍缺失，不能生成可采用的程序。');
 return {definition:validateComputationDefinition({method:output.method,program:output.program,expectedOutput:output.expectedOutput,limits:output.limits}),missingInputs:[],explanation:output.explanation};
}
export function checkComputationProgram(program,{signal}={}){return new Promise((resolve,reject)=>{
 const checker="import ast,sys,json\ntry:\n tree=ast.parse(sys.stdin.read())\n allowed={'math','cmath','statistics','decimal','fractions','itertools','functools','collections','json','ast','random','operator','csv','io','array','bisect','heapq','datetime'}\n for n in ast.walk(tree):\n  if isinstance(n,ast.Import) and any(a.name.split('.')[0] not in allowed for a in n.names): raise ValueError('Unsupported import')\n  if isinstance(n,ast.ImportFrom) and (n.level or (n.module or '').split('.')[0] not in allowed): raise ValueError('Unsupported import')\n  if isinstance(n,ast.Call) and isinstance(n.func,ast.Name) and n.func.id in {'eval','exec','compile','__import__','open','input'}: raise ValueError('Unsupported dynamic execution or I/O')\n  if isinstance(n,ast.Attribute) and n.attr.startswith('__'): raise ValueError('Unsupported private attribute')\n print(json.dumps({'valid':True}))\nexcept (SyntaxError,ValueError,RecursionError) as e:\n print(json.dumps({'valid':False,'line':getattr(e,'lineno',None)}))\n";
 const child=spawn(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B','-c',checker],{stdio:['pipe','pipe','pipe']});let out='',size=0;
 const abort=()=>child.kill('SIGKILL'),timer=setTimeout(abort,4000);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 child.stdout.on('data',v=>{size+=v.length;if(size>4000)abort();else out+=v;});child.stderr.on('data',()=>{});child.stdin.on('error',()=>{});child.stdin.end(program);
 const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);};
 child.on('error',()=>{done();reject(new Error('程序检查器不可用。'));});child.on('close',code=>{done();if(code!==0)return reject(new Error('程序语法检查未完成。'));try{const r=JSON.parse(out);r.valid?resolve(true):reject(new Error(`生成的程序未通过语法或支持范围检查${r.line?'（第 '+r.line+' 行）':''}。`));}catch{reject(new Error('程序检查器返回无效结果。'));}});
});}
