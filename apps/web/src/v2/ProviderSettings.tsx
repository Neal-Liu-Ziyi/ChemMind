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
 const check=useMutation({mutationFn:async()=>{const result=await call<{verified?:string}>('/check',payload());if(result.verified!=='model-generation')throw new Error(t('Restart the local service to enable the model generation check.','请重启本机服务，启用实际模型生成检查。'));return result;},onSuccess:()=>setNotice(t('Connection successful. The selected model responded and is ready to use.','连接成功，所选模型已实际回复，可以使用。'))});
 const busy=save.isPending||check.isPending;
 const edited=()=>{setNotice('');save.reset();check.reset();};
 return <form className="provider-settings-form" onSubmit={e=>{e.preventDefault();save.mutate();}}>
 <p>{t('OpenAI-compatible service. Settings are saved on this computer and apply after restarting the service.','OpenAI 兼容服务。配置保存在本机，重启服务后生效。')}</p>
 <label>{t('API base URL','API 地址')}<input type="url" required disabled={busy} value={baseUrl} placeholder="https://model-provider.invalid/v1" onChange={e=>{setBaseUrl(e.target.value);edited();}}/></label>
 <p className="settings-note">{t('Enter the full base URL supplied by your provider, including /v1 only if required.','填写服务商提供的完整基础地址；只有服务商要求时才带 /v1。')}</p>
 <label>{t('Model name','模型名称')}<input required disabled={busy} value={model} placeholder="gpt-5.6-terra" onChange={e=>{setModel(e.target.value);edited();}}/></label>
 <label>API Key <span>{apiKey?t('New key entered · not saved yet','已输入新密钥，尚未保存'):initial.keyConfigured?t('Configured · leave blank to keep the saved key','已配置，留空保留现有密钥'):t('Not configured','未配置')}</span><input type="password" autoComplete="new-password" disabled={busy} value={apiKey} className={initial.keyConfigured?'has-saved-key':''} placeholder={initial.keyConfigured?'••••••••••••••••':t('Enter your API key','请输入 API Key')} onChange={e=>{setApiKey(e.target.value);edited();}}/></label>
 <p className="settings-note">{t('Changing the address requires a key for that service. Connection checks make one short model request without project content; a small usage charge may apply.','更换地址时请填写该服务的密钥。检查连接会发起一次简短的模型测试，不发送项目内容，可能产生少量调用费用。')}</p>
 <div className="settings-actions"><button className="button button-primary" disabled={busy} type="submit">{save.isPending?t('Saving…','正在保存…'):t('Save settings','保存设置')}</button><button className="button button-secondary" type="button" disabled={busy||!baseUrl||!model} onClick={()=>check.mutate()}>{check.isPending?t('Checking…','正在检查…'):t('Check connection','检查连接')}</button></div>
 {(save.error||check.error)&&<p role="alert">{(save.error||check.error)?.message}</p>}{notice&&<p role="status">{notice}</p>}
 </form>;
}
