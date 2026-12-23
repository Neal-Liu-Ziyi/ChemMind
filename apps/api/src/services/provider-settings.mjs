import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {authorizeNetworkEgress,resolveAndAuthorizeNetworkEgress} from '@auto-r/agent';
import {providerProbe,providerDigest} from './configured-provider-profile.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const fingerprint=text=>createHash('sha256').update(text).digest('hex');
const fail=message=>{throw Object.assign(new Error(message),{providerSettingsError:true});};
export function normalizeProviderInput(input){
 if(!input||typeof input!=='object')fail('请填写 API 配置。');
 const baseUrl=String(input.baseUrl||'').trim().replace(/\/+$/,''),model=String(input.model||'').trim();
 let url;try{url=new URL(baseUrl);}catch{fail('API 地址无效。');}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||baseUrl.length>1000||/[\s"'`\\]/.test(baseUrl))fail('请使用不含账号、查询参数或片段的 HTTPS API 地址。');
 const probePath=`${url.pathname.replace(/\/+$/,'')||''}/responses`;
 try{
  authorizeNetworkEgress({url:`${baseUrl}/responses`,method:'POST',dataClass:'model-context'},[{policyId:'provider-settings-probe',baseUrl:url.origin,pathPrefix:probePath,methods:['POST'],dataClasses:['model-context']}]);
 }catch{
  fail('API 地址不能指向本机、内网或云元数据保留地址。');
 }
 if(!model||model.length>200||!/^[a-zA-Z0-9._:/-]+$/.test(model))fail('请填写有效的模型名称。');
 const apiKey=typeof input.apiKey==='string'?input.apiKey.trim():'';
 if(apiKey&&(apiKey.length>4096||!/^[\x21-\x7e]+$/.test(apiKey)||/["'`\\#]/.test(apiKey)))fail('API Key 格式无效，请粘贴单行密钥。');
 return {baseUrl,model,apiKey};
}
const keychainCredential=(service,account)=>{if(process.platform!=='darwin')return '';try{return execFileSync('security',['find-generic-password','-s',service,'-a',account,'-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:3000}).trim();}catch{return '';}};
export function createProviderSettings({
 directory=process.env.AUTO_R_USER_SETTINGS_DIR||process.env.AUTO_R_PUBLIC_SETTINGS_DIR||root,
 environment=process.env,
 fetcher=fetch,
 egressAuthorizer=fetcher===fetch?resolveAndAuthorizeNetworkEgress:null,
 allowHostFallbacks=!(environment.AUTO_R_WORKSPACE_CHILD==='1'||Boolean(environment.AUTO_R_USER_SETTINGS_DIR)),
 readKeychain=allowHostFallbacks?keychainCredential:()=>'',
 applyLive=environment===process.env,
 recordVerification=async input=>(await import('./provider-settings-verification.mjs')).recordSettingsVerification(input)
}={}){
 const filename=path.join(directory,'.env');
 const read=()=>{if(fs.existsSync(filename)&&fs.lstatSync(filename).isSymbolicLink())fail('配置文件为符号链接，无法在设置中修改。');const text=fs.existsSync(filename)?fs.readFileSync(filename,'utf8'):'';return {text,values:parseEnv(text),revision:fingerprint(text)};};
 const saved=record=>({baseUrl:record.values.MODELING_AI_BASE_URL||(allowHostFallbacks?environment.MODELING_AI_BASE_URL:'')||'',model:record.values.MODELING_AI_MODEL||(allowHostFallbacks?environment.MODELING_AI_MODEL:'')||''});
 const resolveKey=record=>{
  if(record.values.MODELING_AI_API_KEY)return {value:record.values.MODELING_AI_API_KEY,source:'environment'};
  if(allowHostFallbacks&&environment.MODELING_AI_API_KEY)return {value:environment.MODELING_AI_API_KEY,source:'environment'};
  if(allowHostFallbacks){
   const credential=readKeychain(record.values.MODELING_AI_KEYCHAIN_SERVICE||environment.MODELING_AI_KEYCHAIN_SERVICE||'AutoResearch-Chemistry.ModelProvider',record.values.MODELING_AI_KEYCHAIN_ACCOUNT||environment.MODELING_AI_KEYCHAIN_ACCOUNT||'AutoResearch-Chemistry');
   if(credential)return {value:credential,source:'macos-keychain'};
   const fallback=path.join(directory,'openai_key.txt');
   if(fs.existsSync(fallback)&&!fs.lstatSync(fallback).isSymbolicLink()){
    const value=fs.readFileSync(fallback,'utf8').trim();if(value&&!/[\r\n]/.test(value))return {value:value,source:'environment'};
   }
  }
  return {value:'',source:null};
 };
 const key=record=>resolveKey(record).value;
 const status=()=>{const record=read();return {...saved(record),revision:record.revision,keyConfigured:!!key(record),restartRequired:!applyLive};};
 const prepare=input=>{const record=read(),next=normalizeProviderInput(input);
  if(input.revision!==record.revision)fail('配置已变化，请重新打开设置后再保存或检查。');
  if(next.baseUrl!==saved(record).baseUrl.replace(/\/+$/,'')&&!next.apiKey)fail('更换 API 地址时，请重新填写该服务的 API Key。');
  return {record,next};
 };
 return {status,save(input){
  if(input?.clear===true){
   const record=read();
   if(input.revision!==record.revision)fail('配置已变化，请重新打开设置后再保存或检查。');
   const managed=['MODELING_AI_BASE_URL','MODELING_AI_MODEL','MODELING_AI_API_KEY'];
   const lines=record.text.split(/\r?\n/).filter(line=>!managed.some(name=>new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)));
   const prefix=lines.join('\n').replace(/\n*$/,'');
   const text=prefix?`${prefix}\n`:'';
   fs.mkdirSync(directory,{recursive:true,mode:0o700});
   const temp=path.join(directory,`.env.${randomUUID()}.tmp`);
   try{fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});fs.renameSync(temp,filename);}catch{if(fs.existsSync(temp))fs.unlinkSync(temp);fail('无法保存本机配置，请检查文件权限。');}
   if(applyLive){for(const name of managed)delete environment[name];}
   return status();
  }
  const {record,next}=prepare(input);
  const effectiveKey=next.apiKey||key(record);
  const updates={MODELING_AI_BASE_URL:next.baseUrl,MODELING_AI_MODEL:next.model,...(next.apiKey?{MODELING_AI_API_KEY:next.apiKey}:{})};
  const lines=record.text.split(/\r?\n/).filter(line=>!Object.keys(updates).some(name=>new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)));
  const prefix=lines.join('\n').replace(/\n*$/,'');
  const text=(prefix?`${prefix}\n`:'')+Object.entries(updates).map(([name,value])=>`${name}=${value}`).join('\n')+'\n';
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const temp=path.join(directory,`.env.${randomUUID()}.tmp`);
  try{fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});fs.renameSync(temp,filename);}catch{if(fs.existsSync(temp))fs.unlinkSync(temp);fail('无法保存本机配置，请检查文件权限。');}
  if(applyLive){
   environment.MODELING_AI_BASE_URL=next.baseUrl;
   environment.MODELING_AI_MODEL=next.model;
   if(effectiveKey)environment.MODELING_AI_API_KEY=effectiveKey;
   if(environment.AUTO_R_ENABLE_MODEL_ADAPTER!=='false')environment.AUTO_R_ENABLE_MODEL_ADAPTER='true';
  }
  return status();
 },async check(input){
  const {record,next}=prepare(input),credential=next.apiKey||key(record);
  if(!credential)fail('请填写 API Key 后再检查。');
  if(typeof egressAuthorizer==='function'){
   const parsed=new URL(next.baseUrl);
   const probePath=`${parsed.pathname.replace(/\/+$/,'')||''}/responses`;
   try{
    await egressAuthorizer({url:`${next.baseUrl}/responses`,method:'POST',dataClass:'model-context'},[{policyId:'provider-settings-probe',baseUrl:parsed.origin,pathPrefix:probePath,methods:['POST'],dataClasses:['model-context']}]);
   }catch(error){
    fail(error?.code==='EGRESS_RESOLVED_ADDRESS_FORBIDDEN'||error?.code==='EGRESS_DESTINATION_FORBIDDEN'?'API 地址解析到了受保护的内网或云元数据地址，已拦截连接。':'无法解析该 API 域名，请检查 API 地址和网络。');
   }
  }
  const signal=AbortSignal.timeout(60000);let response;
  const requestBody=JSON.stringify({model:next.model,input:'Return probeId auto-r-provider-probe-v1 and status ok using the required JSON schema.',text:{format:{type:'json_schema',name:providerProbe.name,strict:true,schema:providerProbe.schema}},reasoning:{effort:'low'},max_output_tokens:512,store:false,stream:false});
  try{response=await fetcher(`${next.baseUrl}/responses`,{method:'POST',headers:{Authorization:`Bearer ${credential}`,'Content-Type':'application/json'},body:requestBody,redirect:'error',signal});}catch{fail(signal.aborted?'模型测试超时，请稍后重试。':'连接失败，请检查 API 地址、网络和证书。');}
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
  let probe;try{probe=JSON.parse(result.output.filter(i=>i.type==='message'&&i.role==='assistant').flatMap(i=>i.content||[]).filter(p=>p.type==='output_text').map(p=>p.text).join(''));}catch{fail('模型已回复，但未通过聊天所需的结构化输出验证。');}
  if(!probe||probe.probeId!=='auto-r-provider-probe-v1'||probe.status!=='ok'||Object.keys(probe).sort().join(',')!=='probeId,status')fail('模型未通过聊天所需的结构化输出验证。');
  if(read().revision!==record.revision)fail('配置在检查期间已变化，请重新检查当前配置。');
  const keySource=next.apiKey?'environment':resolveKey(record).source;
  let receipt;try{receipt=await recordVerification({baseUrl:next.baseUrl,model:next.model,keySource,requestHash:providerDigest(requestBody),responseHash:providerDigest(JSON.stringify(result)),inputTokens:result.usage?.input_tokens,outputTokens:result.usage?.output_tokens});}catch{fail('模型验证通过，但验证记录保存失败，请重试检查连接。');}
  if(read().revision!==record.revision)fail('配置在检查期间已变化，请重新检查当前配置。');
  const saveRequired=saved(record).baseUrl!==next.baseUrl||saved(record).model!==next.model||!!next.apiKey&&next.apiKey!==key(record);
  const restartRequired=applyLive?false:(environment.MODELING_AI_BASE_URL!==next.baseUrl||environment.MODELING_AI_MODEL!==next.model||credential!==(environment.MODELING_AI_API_KEY||key({...record,values:{}})));
  const chatReady=!restartRequired&&!saveRequired&&(applyLive?environment.AUTO_R_ENABLE_MODEL_ADAPTER!=='false':environment.AUTO_R_ENABLE_MODEL_ADAPTER==='true');
  return {ok:true,verified:'chat-adapter',model:next.model,evaluationId:receipt.evaluationId,chatReady,restartRequired,saveRequired,message:chatReady?'验证通过，聊天模型已就绪。':saveRequired&&applyLive?'聊天兼容性验证通过；请点击保存设置以在当前账号生效。':'聊天兼容性验证通过；保存配置并重启服务后生效。'};
 }};
}
export const providerSettings=createProviderSettings();
