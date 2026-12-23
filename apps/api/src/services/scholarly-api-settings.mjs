import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const fingerprint=text=>createHash('sha256').update(text).digest('hex');
const fail=message=>{throw Object.assign(new Error(message),{providerSettingsError:true});};

export const SCHOLARLY_REFERENCES=Object.freeze({
 googleScholar:'vault://serpapi/google-scholar',
 openAlex:'vault://openalex/api-key',
 unpaywall:'vault://unpaywall/contact-email'
});

function validateSecretKey(value,label){
 const trimmed=typeof value==='string'?value.trim():'';
 if(!trimmed)return '';
 if(trimmed.length>4096||!/^[\x21-\x7e]+$/.test(trimmed)||/["'`\\#]/.test(trimmed)){
  fail(`${label} 格式无效，请粘贴不含空格或引号的单行密钥。`);
 }
 return trimmed;
}

function validateContactEmail(value){
 const trimmed=typeof value==='string'?value.trim():'';
 if(!trimmed)return '';
 if(trimmed.length>254||/[\s"'`\\#<>(),;:]/.test(trimmed)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)){
  fail('Unpaywall 联系邮箱格式无效。');
 }
 return trimmed;
}

export function normalizeScholarlyInput(input){
 if(!input||typeof input!=='object')fail('请填写学术检索 API 配置。');
 return {
  revision:typeof input.revision==='string'?input.revision:'',
  googleScholarApiKey:validateSecretKey(input.googleScholarApiKey,'Google Scholar (SerpApi) API Key'),
  openAlexApiKey:validateSecretKey(input.openAlexApiKey,'OpenAlex API Key'),
  unpaywallEmail:validateContactEmail(input.unpaywallEmail),
  clearGoogleScholar:input.clearGoogleScholar===true,
  clearOpenAlex:input.clearOpenAlex===true,
  clearUnpaywall:input.clearUnpaywall===true
 };
}

async function readBoundedJson(response,maxBytes=65536){
 const reader=response.body?.getReader();
 if(!reader)fail('服务未返回有效响应。');
 const chunks=[];let length=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.byteLength;
   if(length>maxBytes)fail('服务测试响应过大，无法确认结果。');
   chunks.push(value);
  }
 }finally{
  await reader.cancel();
 }
 try{
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }catch{
  fail('服务未返回有效的 JSON 结果。');
 }
}

export function createScholarlyApiSettings({
 directory=process.env.AUTO_R_USER_SETTINGS_DIR||process.env.AUTO_R_PUBLIC_SETTINGS_DIR||root,
 environment=process.env,
 fetcher=fetch,
 allowHostFallbacks=!(environment.AUTO_R_WORKSPACE_CHILD==='1'||Boolean(environment.AUTO_R_USER_SETTINGS_DIR)),
 applyLive=environment===process.env
}={}){
 const filename=path.join(directory,'.env');
 const read=()=>{
  if(fs.existsSync(filename)&&fs.lstatSync(filename).isSymbolicLink())fail('配置文件为符号链接，无法在设置中修改。');
  const text=fs.existsSync(filename)?fs.readFileSync(filename,'utf8'):'';
  return {text,values:parseEnv(text),revision:fingerprint(text)};
 };
 const fallbackGoogleScholarKey=()=>{
  if(!allowHostFallbacks)return '';
  for(const candidate of ['google_scholar_key.txt','googla_scholar_key.txt']){
   const file=path.join(directory,candidate);
   if(fs.existsSync(file)&&!fs.lstatSync(file).isSymbolicLink()){
    const value=fs.readFileSync(file,'utf8').trim();
    if(value&&!/[\r\n\s]/.test(value))return value;
   }
  }
  return '';
 };
 const resolveValues=record=>{
  const googleScholarKey=record.values.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY
   ||(allowHostFallbacks?environment.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY||'':'')
   ||fallbackGoogleScholarKey();
  const openAlexKey=record.values.SCHOLARLY_OPENALEX_API_KEY
   ||(allowHostFallbacks?environment.SCHOLARLY_OPENALEX_API_KEY||'':'');
  const unpaywallEmail=record.values.SCHOLARLY_UNPAYWALL_EMAIL
   ||(allowHostFallbacks?environment.SCHOLARLY_UNPAYWALL_EMAIL||'':'');
  return {googleScholarKey,openAlexKey,unpaywallEmail};
 };
 const status=()=>{
  const record=read();
  const resolved=resolveValues(record);
  return {
   revision:record.revision,
   googleScholar:{configured:Boolean(resolved.googleScholarKey)},
   openAlex:{configured:Boolean(resolved.openAlexKey)},
   unpaywall:{configured:Boolean(resolved.unpaywallEmail)},
   onlineLiteratureEnabled:environment.AUTO_R_ENABLE_ONLINE_LITERATURE!=='false',
   restartRequired:!applyLive
  };
 };

 return {
  status,
  save(input){
   const record=read();
   const next=normalizeScholarlyInput(input);
   if(next.revision!==record.revision)fail('配置已变化，请重新打开设置后再保存。');
   const current=resolveValues(record);
   const googleScholarKey=next.clearGoogleScholar?'':(next.googleScholarApiKey||current.googleScholarKey);
   const openAlexKey=next.clearOpenAlex?'':(next.openAlexApiKey||current.openAlexKey);
   const unpaywallEmail=next.clearUnpaywall?'':(next.unpaywallEmail||current.unpaywallEmail);

   const managedKeys=[
    'SCHOLARLY_GOOGLE_SCHOLAR_API_KEY','SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF',
    'SCHOLARLY_OPENALEX_API_KEY','SCHOLARLY_OPENALEX_CREDENTIAL_REF',
    'SCHOLARLY_UNPAYWALL_EMAIL','SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF'
   ];
   const updates={};
   if(googleScholarKey){
    updates.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY=googleScholarKey;
    updates.SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF=SCHOLARLY_REFERENCES.googleScholar;
   }
   if(openAlexKey){
    updates.SCHOLARLY_OPENALEX_API_KEY=openAlexKey;
    updates.SCHOLARLY_OPENALEX_CREDENTIAL_REF=SCHOLARLY_REFERENCES.openAlex;
   }
   if(unpaywallEmail){
    updates.SCHOLARLY_UNPAYWALL_EMAIL=unpaywallEmail;
    updates.SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF=SCHOLARLY_REFERENCES.unpaywall;
   }

   const lines=record.text.split(/\r?\n/).filter(line=>!managedKeys.some(name=>new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)));
   const prefix=lines.join('\n').replace(/\n*$/,'');
   const suffix=Object.entries(updates).map(([name,value])=>`${name}=${value}`).join('\n');
   const text=[prefix,suffix].filter(Boolean).join('\n')+'\n';
   fs.mkdirSync(directory,{recursive:true,mode:0o700});
   const temp=path.join(directory,`.env.${randomUUID()}.tmp`);
   try{
    fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});
    fs.renameSync(temp,filename);
   }catch{
    if(fs.existsSync(temp))fs.unlinkSync(temp);
    fail('无法保存当前账号的 API 配置，请检查目录权限。');
   }

   if(applyLive){
    for(const key of managedKeys)delete environment[key];
    Object.assign(environment,updates);
    if(environment.AUTO_R_ENABLE_ONLINE_LITERATURE!=='false')environment.AUTO_R_ENABLE_ONLINE_LITERATURE='true';
   }
   return status();
  },
  async check(input){
   const record=read();
   const provider=String(input?.provider||'').trim();
   if(!['google-scholar','openalex','unpaywall'].includes(provider))fail('请选择要测试的学术检索服务。');
   const next=normalizeScholarlyInput(input);
   if(next.revision&&next.revision!==record.revision)fail('配置已变化，请重新打开设置后再检查。');
   const current=resolveValues(record);
   const signal=AbortSignal.timeout(15000);

   if(provider==='google-scholar'){
    const apiKey=next.clearGoogleScholar?'':(next.googleScholarApiKey||current.googleScholarKey);
    if(!apiKey)fail('请先填写 Google Scholar (SerpApi) API Key 后再测试。');
    const url=new URL('https://serpapi.com/search');
    url.searchParams.set('engine','google_scholar');
    url.searchParams.set('q','palladium catalysis');
    url.searchParams.set('num','1');
    url.searchParams.set('hl','en');
    url.searchParams.set('api_key',apiKey);
    let response;
    try{response=await fetcher(url.toString(),{method:'GET',headers:{accept:'application/json'},redirect:'error',signal});}
    catch{fail(signal.aborted?'Google Scholar (SerpApi) 连接超时，请稍后重试。':'Google Scholar (SerpApi) 连接失败，请检查网络。');}
    if(!response.ok){
     await response.body?.cancel();
     fail(response.status===401||response.status===403?'SerpApi 认证未通过，请检查 API Key。':response.status===429?'SerpApi 额度不足或触发限流，请检查账户配额。':`SerpApi 返回 HTTP ${response.status}。`);
    }
    const body=await readBoundedJson(response);
    if(body?.error||!Array.isArray(body?.organic_results))fail('SerpApi 未返回有效的 Google Scholar 检索结果，请检查密钥状态。');
    return {ok:true,provider,saveRequired:Boolean(next.googleScholarApiKey&&next.googleScholarApiKey!==current.googleScholarKey),message:'Google Scholar (SerpApi) 连接验证通过。'};
   }

   if(provider==='openalex'){
    const apiKey=next.clearOpenAlex?'':(next.openAlexApiKey||current.openAlexKey);
    const url=new URL('https://api.openalex.org/works');
    url.searchParams.set('search','catalysis');
    url.searchParams.set('per_page','1');
    let response;
    try{response=await fetcher(url.toString(),{method:'GET',headers:{accept:'application/json',...(apiKey?{Authorization:`Bearer ${apiKey}`}:{})},redirect:'error',signal});}
    catch{fail(signal.aborted?'OpenAlex 连接超时，请稍后重试。':'OpenAlex 连接失败，请检查网络。');}
    if(!response.ok){
     await response.body?.cancel();
     fail(response.status===401||response.status===403?'OpenAlex API Key 认证未通过，请检查密钥。':response.status===429?'OpenAlex 请求触发限流，请稍后重试。':`OpenAlex 返回 HTTP ${response.status}。`);
    }
    const body=await readBoundedJson(response);
    if(!Array.isArray(body?.results))fail('OpenAlex 未返回有效的检索结果。');
    return {ok:true,provider,authenticated:Boolean(apiKey),saveRequired:Boolean(next.openAlexApiKey&&next.openAlexApiKey!==current.openAlexKey),message:apiKey?'OpenAlex（已带个人 API Key）连接验证通过。':'OpenAlex 公共检索连接正常（未配置个人 API Key）。'};
   }

   const email=next.clearUnpaywall?'':(next.unpaywallEmail||current.unpaywallEmail);
   if(!email)fail('请先填写 Unpaywall 联系邮箱后再测试。');
   const url=new URL('https://api.unpaywall.org/v2/10.1038/nature12373');
   url.searchParams.set('email',email);
   let response;
   try{response=await fetcher(url.toString(),{method:'GET',headers:{accept:'application/json'},redirect:'error',signal});}
   catch{fail(signal.aborted?'Unpaywall 连接超时，请稍后重试。':'Unpaywall 连接失败，请检查网络。');}
   if(!response.ok){
    await response.body?.cancel();
    fail(response.status===401||response.status===403||response.status===422?'Unpaywall 拒绝了该联系邮箱，请检查邮箱格式。':response.status===429?'Unpaywall 触发限流，请稍后重试。':`Unpaywall 返回 HTTP ${response.status}。`);
   }
   const body=await readBoundedJson(response);
   if(!body?.doi)fail('Unpaywall 未返回有效的论文开放获取记录。');
   return {ok:true,provider,saveRequired:Boolean(next.unpaywallEmail&&next.unpaywallEmail!==current.unpaywallEmail),message:'Unpaywall 开放获取解析连接验证通过。'};
  }
 };
}

export const scholarlyApiSettings=createScholarlyApiSettings();
