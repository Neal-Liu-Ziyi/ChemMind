import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Eye,EyeOff} from 'lucide-react';
import {localized,useLocale} from './localization';

type Configuration={baseUrl:string;model:string;keyConfigured:boolean;revision:string;restartRequired?:boolean};
type ScholarlyConfiguration={
 revision:string;
 googleScholar:{configured:boolean};
 openAlex:{configured:boolean};
 unpaywall:{configured:boolean};
 onlineLiteratureEnabled?:boolean;
 restartRequired?:boolean;
};

async function callJson<T>(endpoint:string,input?:unknown):Promise<T>{
 const response=await fetch(endpoint,{method:input?'POST':'GET',headers:input?{'Content-Type':'application/json'}:undefined,body:input?JSON.stringify(input):undefined});
 const text=await response.text();
 let body:{error?:string}={};
 try{body=text?JSON.parse(text):{};}catch{throw new Error('Configuration unavailable');}
 if(!response.ok)throw new Error(body.error||'Configuration unavailable');
 return body as T;
}

export function ProviderSettings(){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh);
 const query=useQuery({queryKey:['provider-settings'],queryFn:()=>callJson<Configuration>('/api/settings/model-provider'),retry:false,refetchOnWindowFocus:false});
 const scholarlyQuery=useQuery({queryKey:['scholarly-api-settings'],queryFn:()=>callJson<ScholarlyConfiguration>('/api/settings/scholarly-apis'),retry:false,refetchOnWindowFocus:false});
 return <>
  <section className="settings-group" aria-labelledby="provider-settings-title"><h3 id="provider-settings-title">{t('Model API','模型 API')}</h3>
   {query.isPending?<p>{t('Loading…','正在读取配置…')}</p>:query.error?<p role="alert">{query.error.message}</p>:query.data?<ProviderForm initial={query.data}/>:null}
  </section>
  <section className="settings-group" aria-labelledby="scholarly-settings-title"><h3 id="scholarly-settings-title">{t('Literature & Search APIs','学术检索与文献 API')}</h3>
   {scholarlyQuery.isPending?<p>{t('Loading…','正在读取配置…')}</p>:scholarlyQuery.data?<ScholarlyApiForm initial={scholarlyQuery.data}/>:<p className="settings-note">{t('Scholarly API settings are temporarily unavailable.','学术检索 API 配置暂不可用。')}</p>}
  </section>
 </>;
}

function ProviderForm({initial}:{initial:Configuration}){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh),client=useQueryClient();
 const [baseUrl,setBaseUrl]=useState(initial.baseUrl),[model,setModel]=useState(initial.model),[apiKey,setApiKey]=useState(''),[showKey,setShowKey]=useState(false),[notice,setNotice]=useState(''),[revision,setRevision]=useState(initial.revision),[keyConfigured,setKeyConfigured]=useState(initial.keyConfigured);
 const payload=()=>({baseUrl,model,apiKey,revision});
 const save=useMutation({
  mutationFn:(clear?:boolean)=>callJson<Configuration>('/api/settings/model-provider',clear?{clear:true,revision}:payload()),
  onSuccess:(data,clear)=>{
   setApiKey('');setShowKey(false);setRevision(data.revision);setKeyConfigured(data.keyConfigured);
   if(clear){setBaseUrl('');setModel('');}
   setNotice(clear?t('Cleared your Model API configuration.','已清除当前账号的模型 API 配置。'):data.restartRequired===false?t('Saved and applied to your private workspace.','已保存并在当前账号的独立工作空间立即生效。'):t('Saved. Restart the local service to apply these settings.','已保存。重启本机服务后生效。'));
   client.setQueryData(['provider-settings'],data);
   void client.invalidateQueries({queryKey:['system-status']});
  }
 });
 const check=useMutation({
  mutationFn:async()=>{
   const result=await callJson<{verified?:string;chatReady?:boolean;saveRequired?:boolean;restartRequired?:boolean}>('/api/settings/model-provider/check',payload());
   if(result.verified!=='chat-adapter')throw new Error(t('Update and restart the service to enable chat compatibility verification.','请更新并重启服务，启用聊天兼容性验证。'));
   return result;
  },
  onSuccess:result=>setNotice(result.chatReady?t('Verification passed. The chat model is ready.','验证通过，聊天模型已就绪。'):result.saveRequired&&result.restartRequired===false?t('Chat compatibility verified. Save these settings to activate them in your workspace.','聊天兼容性验证通过。请保存设置以在当前账号启用。'):result.saveRequired?t('Chat compatibility verified. Save these settings and restart the service to apply them.','聊天兼容性验证通过。请保存配置并重启服务后使用。'):result.restartRequired?t('Chat compatibility verified. Restart the service to load the saved settings.','聊天兼容性验证通过。请重启服务，加载已保存的配置。'):t('Chat compatibility verified, but model execution is disabled in the service configuration.','聊天兼容性验证通过，但服务配置尚未启用模型调用。'))
 });
 const busy=save.isPending||check.isPending;
 const edited=()=>{setNotice('');save.reset();check.reset();};
 return <form className="provider-settings-form" onSubmit={e=>{e.preventDefault();save.mutate(false);}}>
  <p>{t('OpenAI-compatible service. Stored privately for your account only and never shared with other users.','OpenAI 兼容服务。仅保存在您自己的独立账号空间内，不会与其他用户共享。')}</p>
  <label>{t('API base URL','API 地址')}<input type="url" required disabled={busy} value={baseUrl} placeholder="https://api.example.com/v1" onChange={e=>{setBaseUrl(e.target.value);edited();}}/></label>
  <p className="settings-note">{t('Enter the full base URL supplied by your provider, including /v1 only if required.','填写服务商提供的完整基础地址；只有服务商要求时才带 /v1。')}</p>
  <label>{t('Model name','模型名称')}<input required disabled={busy} value={model} placeholder={t('Provider model ID','服务商模型 ID')} onChange={e=>{setModel(e.target.value);edited();}}/></label>
  <label>API Key <span>{apiKey?t('New key entered · not saved yet','已输入新密钥，尚未保存'):keyConfigured?t('Configured · leave blank to keep the saved key','已配置，留空保留现有密钥'):t('Not configured','未配置')}</span><span className="password-field"><input type={showKey?'text':'password'} autoComplete="new-password" disabled={busy} value={apiKey} className={keyConfigured&&!showKey?'has-saved-key':''} placeholder={keyConfigured?(showKey?t('Saved key is hidden · enter a new key to replace','已存密钥不回显，输入新密钥可替换'):'••••••••••••••••'):t('Enter your API key','请输入 API Key')} onChange={e=>{setApiKey(e.target.value);edited();}}/><button type="button" disabled={busy} aria-label={showKey?t('Hide API key','隐藏 API Key'):t('Show API key','显示 API Key')} onClick={()=>setShowKey(v=>!v)}>{showKey?<EyeOff size={16}/>:<Eye size={16}/>}</button></span></label>
  <p className="settings-note">{t('Changing the address requires a key for that service. Checking sends one short structured test and saves its chat verification record, without project content; a small usage charge may apply.','更换地址时请填写该服务的密钥。检查会进行一次简短的结构化输出测试，并保存聊天验证记录；不发送项目内容，可能产生少量调用费用。')}</p>
  <div className="settings-actions"><button className="button button-primary" disabled={busy} type="submit">{save.isPending?t('Saving…','正在保存…'):t('Save settings','保存设置')}</button><button className="button button-secondary" type="button" disabled={busy||!baseUrl||!model} onClick={()=>check.mutate()}>{check.isPending?t('Checking…','正在检查…'):t('Check connection','检查连接')}</button>{keyConfigured&&<button className="button button-secondary" type="button" disabled={busy} onClick={()=>save.mutate(true)}>{t('Clear key','清除配置')}</button>}</div>
  {(save.error||check.error)&&<p role="alert">{(save.error||check.error)?.message}</p>}{notice&&<p role="status">{notice}</p>}
 </form>;
}

function ScholarlyApiForm({initial}:{initial:ScholarlyConfiguration}){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh),client=useQueryClient();
 const [revision,setRevision]=useState(initial.revision);
 const [configured,setConfigured]=useState({
  googleScholar:initial.googleScholar.configured,
  openAlex:initial.openAlex.configured,
  unpaywall:initial.unpaywall.configured
 });
 const [googleScholarApiKey,setGoogleScholarApiKey]=useState('');
 const [openAlexApiKey,setOpenAlexApiKey]=useState('');
 const [unpaywallEmail,setUnpaywallEmail]=useState('');
 const [showScholarKey,setShowScholarKey]=useState(false);
 const [showOpenAlexKey,setShowOpenAlexKey]=useState(false);
 const [clearFlags,setClearFlags]=useState({googleScholar:false,openAlex:false,unpaywall:false});
 const [notice,setNotice]=useState('');

 const payload=(extra?:Record<string,unknown>)=>({
  revision,
  googleScholarApiKey,
  openAlexApiKey,
  unpaywallEmail,
  clearGoogleScholar:clearFlags.googleScholar,
  clearOpenAlex:clearFlags.openAlex,
  clearUnpaywall:clearFlags.unpaywall,
  ...extra
 });

 const save=useMutation({
  mutationFn:()=>callJson<ScholarlyConfiguration>('/api/settings/scholarly-apis',payload()),
  onSuccess:data=>{
   setRevision(data.revision);
   setConfigured({googleScholar:data.googleScholar.configured,openAlex:data.openAlex.configured,unpaywall:data.unpaywall.configured});
   setGoogleScholarApiKey('');setOpenAlexApiKey('');setUnpaywallEmail('');
   setShowScholarKey(false);setShowOpenAlexKey(false);
   setClearFlags({googleScholar:false,openAlex:false,unpaywall:false});
   setNotice(t('Saved your literature & scholarly API credentials.','已保存当前账号的学术检索与文献 API 配置。'));
   client.setQueryData(['scholarly-api-settings'],data);
   void client.invalidateQueries({queryKey:['capability-evaluation-status']});
   void client.invalidateQueries({queryKey:['system-status']});
  }
 });

 const check=useMutation({
  mutationFn:(provider:'google-scholar'|'openalex'|'unpaywall')=>callJson<{ok:boolean;message:string;saveRequired?:boolean}>('/api/settings/scholarly-apis/check',payload({provider})),
  onSuccess:result=>setNotice(result.saveRequired?`${result.message} ${t('Remember to click Save settings.','请点击“保存学术 API 设置”使其生效。')}`:result.message)
 });

 const busy=save.isPending||check.isPending;
 const edited=()=>{setNotice('');save.reset();check.reset();};
 const statusText=(hasNew:boolean,isCleared:boolean,isConfigured:boolean,optional=false)=>
  isCleared?t('Will be cleared on save','保存后将清除')
  :hasNew?t('New value entered · not saved yet','已输入新内容，尚未保存')
  :isConfigured?t('Configured · leave blank to keep','已配置，留空保留现有凭据')
  :optional?t('Optional · public pool active without key','可选（不填默认使用免费公共检索池）')
  :t('Not configured','未配置');

 return <form className="scholarly-settings-form" onSubmit={e=>{e.preventDefault();save.mutate();}}>
  <p>{t('Configure your own literature discovery and open-access resolution credentials. Crossref and ChemRxiv work automatically without keys; all keys below belong strictly to your account.','配置您个人的文献检索与开放获取解析凭据。Crossref 与 ChemRxiv 无需密钥即可使用；下方填写的所有 API 凭据仅归当前账号私有。')}</p>

  <div className="scholarly-provider-card">
   <label>Google Scholar (SerpApi) API Key <span>{statusText(!!googleScholarApiKey,clearFlags.googleScholar,configured.googleScholar)}</span>
    <span className="password-field">
     <input type={showScholarKey?'text':'password'} autoComplete="new-password" disabled={busy} value={googleScholarApiKey} className={configured.googleScholar&&!clearFlags.googleScholar&&!showScholarKey?'has-saved-key':''} placeholder={configured.googleScholar&&!clearFlags.googleScholar?(showScholarKey?t('Saved key is hidden · enter a new key to replace','已存密钥不回显，输入新密钥可替换'):'••••••••••••••••'):t('Enter your SerpApi key for Google Scholar','输入您的 SerpApi Google Scholar API Key')} onChange={e=>{setGoogleScholarApiKey(e.target.value);if(e.target.value)setClearFlags(f=>({...f,googleScholar:false}));edited();}}/>
     <button type="button" disabled={busy} aria-label={showScholarKey?t('Hide Google Scholar API key','隐藏 Google Scholar API Key'):t('Show Google Scholar API key','显示 Google Scholar API Key')} onClick={()=>setShowScholarKey(v=>!v)}>{showScholarKey?<EyeOff size={16}/>:<Eye size={16}/>}</button>
    </span>
   </label>
   <div className="scholarly-inline-actions">
    <button className="button button-secondary" type="button" disabled={busy||(!googleScholarApiKey&&(clearFlags.googleScholar||!configured.googleScholar))} onClick={()=>check.mutate('google-scholar')}>{t('Test Google Scholar','测试 Google Scholar')}</button>
    {configured.googleScholar&&<button className="button button-secondary" type="button" disabled={busy} onClick={()=>{setGoogleScholarApiKey('');setClearFlags(f=>({...f,googleScholar:!f.googleScholar}));edited();}}>{clearFlags.googleScholar?t('Keep saved key','撤销清除'):t('Clear','清除')}</button>}
   </div>
  </div>

  <div className="scholarly-provider-card">
   <label>OpenAlex API Key <span>{statusText(!!openAlexApiKey,clearFlags.openAlex,configured.openAlex,true)}</span>
    <span className="password-field">
     <input type={showOpenAlexKey?'text':'password'} autoComplete="new-password" disabled={busy} value={openAlexApiKey} className={configured.openAlex&&!clearFlags.openAlex&&!showOpenAlexKey?'has-saved-key':''} placeholder={configured.openAlex&&!clearFlags.openAlex?(showOpenAlexKey?t('Saved key is hidden · enter a new key to replace','已存密钥不回显，输入新密钥可替换'):'••••••••••••••••'):t('Optional · enter OpenAlex API key for higher rate limits','可选：填写 OpenAlex API Key 以获得更高检索配额')} onChange={e=>{setOpenAlexApiKey(e.target.value);if(e.target.value)setClearFlags(f=>({...f,openAlex:false}));edited();}}/>
     <button type="button" disabled={busy} aria-label={showOpenAlexKey?t('Hide OpenAlex API key','隐藏 OpenAlex API Key'):t('Show OpenAlex API key','显示 OpenAlex API Key')} onClick={()=>setShowOpenAlexKey(v=>!v)}>{showOpenAlexKey?<EyeOff size={16}/>:<Eye size={16}/>}</button>
    </span>
   </label>
   <div className="scholarly-inline-actions">
    <button className="button button-secondary" type="button" disabled={busy} onClick={()=>check.mutate('openalex')}>{t('Test OpenAlex','测试 OpenAlex')}</button>
    {configured.openAlex&&<button className="button button-secondary" type="button" disabled={busy} onClick={()=>{setOpenAlexApiKey('');setClearFlags(f=>({...f,openAlex:!f.openAlex}));edited();}}>{clearFlags.openAlex?t('Keep saved key','撤销清除'):t('Clear','清除')}</button>}
   </div>
  </div>

  <div className="scholarly-provider-card">
   <label>{t('Unpaywall Contact Email (Open-Access PDF Resolver)','Unpaywall 联系邮箱（开放获取全文 PDF 解析）')} <span>{statusText(!!unpaywallEmail,clearFlags.unpaywall,configured.unpaywall)}</span>
    <input type="email" autoComplete="email" disabled={busy} value={unpaywallEmail} placeholder={configured.unpaywall&&!clearFlags.unpaywall?t('Configured · enter a new email to replace','已配置，输入新邮箱可替换'):t('e.g. researcher@university.edu','例如 researcher@university.edu')} onChange={e=>{setUnpaywallEmail(e.target.value);if(e.target.value)setClearFlags(f=>({...f,unpaywall:false}));edited();}}/>
   </label>
   <div className="scholarly-inline-actions">
    <button className="button button-secondary" type="button" disabled={busy||(!unpaywallEmail&&(clearFlags.unpaywall||!configured.unpaywall))} onClick={()=>check.mutate('unpaywall')}>{t('Test Unpaywall','测试 Unpaywall')}</button>
    {configured.unpaywall&&<button className="button button-secondary" type="button" disabled={busy} onClick={()=>{setUnpaywallEmail('');setClearFlags(f=>({...f,unpaywall:!f.unpaywall}));edited();}}>{clearFlags.unpaywall?t('Keep saved email','撤销清除'):t('Clear','清除')}</button>}
   </div>
  </div>

  <div className="settings-actions">
   <button className="button button-primary" disabled={busy} type="submit">{save.isPending?t('Saving…','正在保存…'):t('Save scholarly API settings','保存学术 API 设置')}</button>
  </div>
  {(save.error||check.error)&&<p role="alert">{(save.error||check.error)?.message}</p>}
  {notice&&<p role="status">{notice}</p>}
 </form>;
}
