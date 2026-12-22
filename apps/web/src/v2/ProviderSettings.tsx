import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {localized,useLocale} from './localization';
type Configuration={baseUrl:string;model:string;keyConfigured:boolean;revision:string};
async function call<T>(path:string,input?:unknown):Promise<T>{
 const response=await fetch(`/api/settings/model-provider${path}`,{method:input?'POST':'GET',headers:input?{'Content-Type':'application/json'}:undefined,body:input?JSON.stringify(input):undefined});
 const body=await response.json();if(!response.ok)throw new Error(body.error||'Configuration unavailable');return body;
}
export function ProviderSettings(){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh);
 const query=useQuery({queryKey:['provider-settings'],queryFn:()=>call<Configuration>(''),retry:false,refetchOnWindowFocus:false});
 return <section className="settings-group" aria-labelledby="provider-settings-title"><h3 id="provider-settings-title">{t('Model API','模型 API')}</h3>
 {query.isPending?<p>{t('Loading…','正在读取配置…')}</p>:query.error?<p role="alert">{query.error.message}</p>:query.data?<ProviderForm initial={query.data}/>:null}</section>;
}
function ProviderForm({initial}:{initial:Configuration}){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh),client=useQueryClient();
 const [baseUrl,setBaseUrl]=useState(initial.baseUrl),[model,setModel]=useState(initial.model),[apiKey,setApiKey]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(initial.revision);
 const payload=()=>({baseUrl,model,apiKey,revision});
 const save=useMutation({mutationFn:()=>call<Configuration>('',payload()),onSuccess:data=>{setApiKey('');setRevision(data.revision);setNotice(t('Saved. Restart the local service to apply these settings.','已保存。重启本机服务后生效。'));client.setQueryData(['provider-settings'],data);}});
 const check=useMutation({mutationFn:async()=>{const result=await call<{verified?:string;chatReady?:boolean;saveRequired?:boolean;restartRequired?:boolean}>('/check',payload());if(result.verified!=='chat-adapter')throw new Error(t('Update and restart the service to enable chat compatibility verification.','请更新并重启服务，启用聊天兼容性验证。'));return result;},onSuccess:result=>setNotice(result.chatReady?t('Verification passed. The chat model is ready.','验证通过，聊天模型已就绪。'):result.saveRequired?t('Chat compatibility verified. Save these settings and restart the service to apply them.','聊天兼容性验证通过。请保存配置并重启服务后使用。'):result.restartRequired?t('Chat compatibility verified. Restart the service to load the saved settings.','聊天兼容性验证通过。请重启服务，加载已保存的配置。'):t('Chat compatibility verified, but model execution is disabled in the service configuration.','聊天兼容性验证通过，但服务配置尚未启用模型调用。'))});
 const busy=save.isPending||check.isPending;
 const edited=()=>{setNotice('');save.reset();check.reset();};
 return <form className="provider-settings-form" onSubmit={e=>{e.preventDefault();save.mutate();}}>
 <p>{t('OpenAI-compatible service. Settings are saved on this computer and apply after restarting the service.','OpenAI 兼容服务。配置保存在本机，重启服务后生效。')}</p>
 <label>{t('API base URL','API 地址')}<input type="url" required disabled={busy} value={baseUrl} placeholder="https://api.example.com/v1" onChange={e=>{setBaseUrl(e.target.value);edited();}}/></label>
 <p className="settings-note">{t('Enter the full base URL supplied by your provider, including /v1 only if required.','填写服务商提供的完整基础地址；只有服务商要求时才带 /v1。')}</p>
 <label>{t('Model name','模型名称')}<input required disabled={busy} value={model} placeholder={t('Provider model ID','服务商模型 ID')} onChange={e=>{setModel(e.target.value);edited();}}/></label>
 <label>API Key <span>{apiKey?t('New key entered · not saved yet','已输入新密钥，尚未保存'):initial.keyConfigured?t('Configured · leave blank to keep the saved key','已配置，留空保留现有密钥'):t('Not configured','未配置')}</span><input type="password" autoComplete="new-password" disabled={busy} value={apiKey} className={initial.keyConfigured?'has-saved-key':''} placeholder={initial.keyConfigured?'••••••••••••••••':t('Enter your API key','请输入 API Key')} onChange={e=>{setApiKey(e.target.value);edited();}}/></label>
 <p className="settings-note">{t('Changing the address requires a key for that service. Checking sends one short structured test and saves its chat verification record, without project content; a small usage charge may apply.','更换地址时请填写该服务的密钥。检查会进行一次简短的结构化输出测试，并保存聊天验证记录；不发送项目内容，可能产生少量调用费用。')}</p>
 <div className="settings-actions"><button className="button button-primary" disabled={busy} type="submit">{save.isPending?t('Saving…','正在保存…'):t('Save settings','保存设置')}</button><button className="button button-secondary" type="button" disabled={busy||!baseUrl||!model} onClick={()=>check.mutate()}>{check.isPending?t('Checking…','正在检查…'):t('Check connection','检查连接')}</button></div>
 {(save.error||check.error)&&<p role="alert">{(save.error||check.error)?.message}</p>}{notice&&<p role="status">{notice}</p>}
 </form>;
}
