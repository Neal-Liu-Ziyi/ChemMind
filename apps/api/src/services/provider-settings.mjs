import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const fingerprint=text=>createHash('sha256').update(text).digest('hex');
const fail=message=>{throw Object.assign(new Error(message),{providerSettingsError:true});};
export function normalizeProviderInput(input){
 if(!input||typeof input!=='object')fail('请填写 API 配置。');
 const baseUrl=String(input.baseUrl||'').trim().replace(/\/+$/,''),model=String(input.model||'').trim();
 let url;try{url=new URL(baseUrl);}catch{fail('API 地址无效。');}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||baseUrl.length>1000||/[\s"'`\\]/.test(baseUrl))fail('请使用不含账号、查询参数或片段的 HTTPS API 地址。');
 if(!model||model.length>200||!/^[a-zA-Z0-9._:/-]+$/.test(model))fail('请填写有效的模型名称。');
 const apiKey=typeof input.apiKey==='string'?input.apiKey.trim():'';
 if(apiKey&&(apiKey.length>4096||!/^[\x21-\x7e]+$/.test(apiKey)||/["'`\\#]/.test(apiKey)))fail('API Key 格式无效，请粘贴单行密钥。');
 return {baseUrl,model,apiKey};
}
const keychainCredential=(service,account)=>{if(process.platform!=='darwin')return '';try{return execFileSync('security',['find-generic-password','-s',service,'-a',account,'-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:3000}).trim();}catch{return '';}};
export function createProviderSettings({directory=root,environment=process.env,fetcher=fetch,readKeychain=keychainCredential}={}){
 const filename=path.join(directory,'.env');
 const read=()=>{if(fs.existsSync(filename)&&fs.lstatSync(filename).isSymbolicLink())fail('配置文件为符号链接，无法在设置中修改。');const text=fs.existsSync(filename)?fs.readFileSync(filename,'utf8'):'';return {text,values:parseEnv(text),revision:fingerprint(text)};};
 const saved=record=>({baseUrl:record.values.MODELING_AI_BASE_URL||environment.MODELING_AI_BASE_URL||'',model:record.values.MODELING_AI_MODEL||environment.MODELING_AI_MODEL||''});
 const key=record=>{
  if(record.values.MODELING_AI_API_KEY)return record.values.MODELING_AI_API_KEY;
  if(environment.MODELING_AI_API_KEY)return environment.MODELING_AI_API_KEY;
  const credential=readKeychain(record.values.MODELING_AI_KEYCHAIN_SERVICE||environment.MODELING_AI_KEYCHAIN_SERVICE||'AutoResearch-Chemistry.ModelProvider',record.values.MODELING_AI_KEYCHAIN_ACCOUNT||environment.MODELING_AI_KEYCHAIN_ACCOUNT||'AutoResearch-Chemistry');
  if(credential)return credential;
  const fallback=path.join(directory,'openai_key.txt');
  if(fs.existsSync(fallback)&&!fs.lstatSync(fallback).isSymbolicLink()){
   const value=fs.readFileSync(fallback,'utf8').trim();if(value&&!/[\r\n]/.test(value))return value;
  }
  return '';
 };
 const status=()=>{const record=read();return {...saved(record),revision:record.revision,keyConfigured:!!key(record),restartRequired:true};};
 const prepare=input=>{const record=read(),next=normalizeProviderInput(input);
  if(input.revision!==record.revision)fail('配置已变化，请重新打开设置后再保存或检查。');
  if(next.baseUrl!==saved(record).baseUrl.replace(/\/+$/,'')&&!next.apiKey)fail('更换 API 地址时，请重新填写该服务的 API Key。');
  return {record,next};
 };
 return {status,save(input){
  const {record,next}=prepare(input);
  const updates={MODELING_AI_BASE_URL:next.baseUrl,MODELING_AI_MODEL:next.model,...(next.apiKey?{MODELING_AI_API_KEY:next.apiKey}:{})};
  const lines=record.text.split(/\r?\n/).filter(line=>!Object.keys(updates).some(name=>new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)));
  const text=lines.join('\n').replace(/\n*$/,'')+'\n'+Object.entries(updates).map(([name,value])=>`${name}=${value}`).join('\n')+'\n';
  const temp=path.join(directory,`.env.${randomUUID()}.tmp`);
  try{fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});fs.renameSync(temp,filename);}catch{if(fs.existsSync(temp))fs.unlinkSync(temp);fail('无法保存本机配置，请检查文件权限。');}
  return status();
 },async check(input){
  const {record,next}=prepare(input),credential=next.apiKey||key(record);
  if(!credential)fail('请填写 API Key 后再检查。');
  const signal=AbortSignal.timeout(60000);let response;
  try{response=await fetcher(`${next.baseUrl}/responses`,{method:'POST',headers:{Authorization:`Bearer ${credential}`,'Content-Type':'application/json'},body:JSON.stringify({model:next.model,input:'Reply with OK only.',max_output_tokens:512,store:false,stream:false}),redirect:'error',signal});}catch{fail(signal.aborted?'模型测试超时，请稍后重试。':'连接失败，请检查 API 地址、网络和证书。');}
  if(!response.ok){await response.body?.cancel();fail(response.status===401||response.status===403?'认证未通过，请检查该服务的 API Key。':response.status===429?'服务限流或额度不足，请检查账户后重试。':response.status===404?'模型或生成接口不存在，请核对模型名称和 API 地址（含 /v1 路径）。':`模型测试返回 HTTP ${response.status}，请检查模型权限及服务配置。`);}
  let result;
  try{
   // Bound even a misconfigured endpoint returning an unexpected large body.
   const reader=response.body?.getReader();if(!reader)fail('模型未返回有效的生成结果。');
   const chunks=[];let length=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>65536)fail('模型测试响应过大，无法确认结果。');chunks.push(value);}}finally{await reader.cancel();}
   result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }catch(error){if(error.providerSettingsError)throw error;fail(signal.aborted?'模型测试超时，请稍后重试。':'服务未返回有效的模型生成结果，请核对 API 地址和接口兼容性。');}
  const generated=result?.output?.some(item=>item.type==='message'&&item.role==='assistant'&&item.content?.some(part=>part.type==='output_text'&&typeof part.text==='string'&&part.text.trim()));
  if(result.error||result.status!=='completed'||!generated)fail('模型未完成有效回复，请核对模型可用性后重试。');
  return {ok:true,verified:'model-generation',model:next.model,message:'连接成功，所选模型已实际回复，可以使用。'};
 }};
}
export const providerSettings=createProviderSettings();
