import {useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {Eye,EyeOff} from 'lucide-react';
import {localized,useLocale} from './localization';

type EmailDeliveryStatus={
 revision:string;
 publicUrl:string;
 smtpHost:string;
 smtpPort:number;
 smtpUser:string;
 mailFrom:string;
 passwordConfigured:boolean;
 emailEnabled:boolean;
 restartRequired?:boolean;
};

async function callEmailSettings<T>(path:string,input?:unknown):Promise<T>{
 const response=await fetch(`/api/settings/email-delivery${path}`,{
  method:input?'POST':'GET',
  headers:input?{'Content-Type':'application/json'}:undefined,
  body:input?JSON.stringify(input):undefined
 });
 const text=await response.text();
 let body:{error?:string}={};
 try{body=text?JSON.parse(text):{};}catch{throw new Error('Configuration unavailable');}
 if(!response.ok)throw new Error(body.error||'Configuration unavailable');
 return body as T;
}

export function EmailDeliverySettings(){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh);
 const query=useQuery({queryKey:['email-delivery-settings'],queryFn:()=>callEmailSettings<EmailDeliveryStatus>(''),retry:false,refetchOnWindowFocus:false});
 return <section className="settings-group" aria-labelledby="email-delivery-settings-title">
  <div className="settings-group-heading">
   <div>
    <h3 id="email-delivery-settings-title">{t('Platform Email Delivery (SMTP · Admin)','平台邮件推送（SMTP · 管理员专属）')}</h3>
    <p>{t('Powers self-service account registration, email verification and password recovery.', '用于全站新用户邮箱验证注册、邮箱绑定与自助找回密码。')}</p>
   </div>
  </div>
  {query.isPending?<p>{t('Loading…','正在读取配置…')}</p>:query.data?<EmailDeliveryForm initial={query.data}/>:<p className="settings-note">{t('Email delivery settings are temporarily unavailable.','邮件服务配置暂不可用。')}</p>}
 </section>;
}

function EmailDeliveryForm({initial}:{initial:EmailDeliveryStatus}){
 const {interfaceLanguage}=useLocale(),t=(en:string,zh:string)=>localized(interfaceLanguage,en,zh),client=useQueryClient();
 const [revision,setRevision]=useState(initial.revision);
 const [publicUrl,setPublicUrl]=useState(initial.publicUrl||window.location.origin);
 const [smtpHost,setSmtpHost]=useState(initial.smtpHost);
 const [smtpPort,setSmtpPort]=useState(String(initial.smtpPort||465));
 const [smtpUser,setSmtpUser]=useState(initial.smtpUser);
 const [smtpPassword,setSmtpPassword]=useState('');
 const [showPassword,setShowPassword]=useState(false);
 const [mailFrom,setMailFrom]=useState(initial.mailFrom);
 const [passwordConfigured,setPasswordConfigured]=useState(initial.passwordConfigured);
 const [emailEnabled,setEmailEnabled]=useState(initial.emailEnabled);
 const [testRecipient,setTestRecipient]=useState('');
 const [notice,setNotice]=useState('');

 const payload=(extra?:Record<string,unknown>)=>({
  revision,
  publicUrl,
  smtpHost,
  smtpPort:Number(smtpPort),
  smtpUser,
  smtpPassword,
  mailFrom,
  ...extra
 });

 const save=useMutation({
  mutationFn:(clear?:boolean)=>callEmailSettings<EmailDeliveryStatus>('',clear?{clear:true,revision}:payload()),
  onSuccess:(data,clear)=>{
   setRevision(data.revision);
   setPasswordConfigured(data.passwordConfigured);
   setEmailEnabled(data.emailEnabled);
   setSmtpPassword('');
   setShowPassword(false);
   if(clear){setSmtpHost('');setSmtpPort('465');setSmtpUser('');setMailFrom('');}
   setNotice(clear?t('Cleared platform SMTP configuration.','已清除平台邮件推送配置。'):t('Saved and activated platform SMTP settings immediately.','已保存并立即启用平台邮件推送配置（无需重启服务）。'));
   client.setQueryData(['email-delivery-settings'],data);
   void client.invalidateQueries({queryKey:['auth-capabilities']});
  }
 });

 const check=useMutation({
  mutationFn:()=>callEmailSettings<{ok:boolean;message:string}>('/check',payload({testRecipient,language:interfaceLanguage})),
  onSuccess:result=>setNotice(result.message)
 });

 const busy=save.isPending||check.isPending;
 const edited=()=>{setNotice('');save.reset();check.reset();};

 const applyPreset=(preset:'aliyun'|'gmail')=>{
  edited();
  if(preset==='aliyun'){
   setSmtpHost('smtpdm.aliyun.com');
   setSmtpPort('465');
   if(!mailFrom||mailFrom.includes('gmail.com'))setMailFrom(smtpUser?`ChemMind <${smtpUser}>`:'ChemMind <noreply@mail.example.com>');
  }else{
   setSmtpHost('smtp.gmail.com');
   setSmtpPort('587');
   if(!publicUrl)setPublicUrl('http://localhost:4173');
   if(!mailFrom||mailFrom.includes('example.com'))setMailFrom(smtpUser?`ChemMind <${smtpUser}>`:'ChemMind <your.account@gmail.com>');
  }
 };

 return <form className="email-delivery-settings-form" onSubmit={e=>{e.preventDefault();save.mutate(false);}}>
  <div className="scholarly-inline-actions">
   <span className={`account-badge ${emailEnabled?'':'is-disabled'}`}>{emailEnabled?t('Email registration enabled','邮件注册已启用'):t('Not configured','尚未启用')}</span>
   <button type="button" className="button button-secondary" disabled={busy} onClick={()=>applyPreset('aliyun')}>{t('Preset: Alibaba Cloud DirectMail','填入阿里云邮件推送预设')}</button>
   <button type="button" className="button button-secondary" disabled={busy} onClick={()=>applyPreset('gmail')}>{t('Preset: Gmail (Local test)','填入 Gmail 测试预设')}</button>
  </div>

  <label>{t('Public platform URL (used in verification links)','平台访问地址（用于生成邮件中的验证链接）')}
   <input type="url" required disabled={busy} value={publicUrl} placeholder="https://chem.example.org" onChange={e=>{setPublicUrl(e.target.value);edited();}}/>
  </label>
  <p className="settings-note">{t('Use your public HTTPS domain in production; http://localhost:4173 works for local testing on this machine.','生产环境请填公网 HTTPS 域名；本机开发测试可填 http://localhost:4173。')}</p>

  <div className="smtp-host-port-grid">
   <label>{t('SMTP host','SMTP 服务器地址')}
    <input required disabled={busy} value={smtpHost} placeholder="smtpdm.aliyun.com / smtp.gmail.com" onChange={e=>{setSmtpHost(e.target.value);edited();}}/>
   </label>
   <label>{t('Port','端口')}
    <input type="number" min={1} max={65535} required disabled={busy} value={smtpPort} placeholder="465" onChange={e=>{setSmtpPort(e.target.value);edited();}}/>
   </label>
  </div>

  <label>{t('SMTP username (sender account)','SMTP 发信账号')}
   <input disabled={busy} value={smtpUser} placeholder="noreply@mail.example.com" onChange={e=>{const nextUser=e.target.value;setSmtpUser(nextUser);if(!mailFrom&&nextUser.includes('@'))setMailFrom(`ChemMind <${nextUser.trim()}>`);edited();}}/>
  </label>

  <label>{t('SMTP password / App password','SMTP 密码 / 应用专用密码')} <span>{smtpPassword?t('New password entered · not saved yet','已输入新密码，尚未保存'):passwordConfigured?t('Configured · leave blank to keep','已配置，留空保留现有密码'):t('Not configured','未配置')}</span>
   <span className="password-field">
    <input type={showPassword?'text':'password'} autoComplete="new-password" disabled={busy} value={smtpPassword} className={passwordConfigured&&!showPassword?'has-saved-key':''} placeholder={passwordConfigured?(showPassword?t('Saved password is hidden · enter new to replace','已存密码不回显，输入新密码可替换'):'••••••••••••••••'):t('Alibaba DirectMail SMTP password or Gmail 16-char App Password','填写阿里云发信地址 SMTP 密码或 Gmail 16 位应用专用密码')} onChange={e=>{setSmtpPassword(e.target.value);edited();}}/>
    <button type="button" disabled={busy} aria-label={showPassword?t('Hide SMTP password','隐藏 SMTP 密码'):t('Show SMTP password','显示 SMTP 密码')} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button>
   </span>
  </label>

  <label>{t('Sender display (From header)','发件人显示（From）')}
   <input required disabled={busy} value={mailFrom} placeholder="ChemMind <noreply@mail.example.com>" onChange={e=>{setMailFrom(e.target.value);edited();}}/>
  </label>
  <p className="settings-note">{t('Alibaba Cloud DirectMail note: use SSL port 465, and ensure the email inside <...> matches SMTP username.', '阿里云邮件推送注意：请使用 SSL 465 端口，且“发件人显示”尖括号内的邮箱必须与“SMTP 发信账号”完全一致。')}</p>

  <div className="scholarly-provider-card">
   <label>{t('Test recipient email','测试收件邮箱')}
    <input type="email" disabled={busy} value={testRecipient} placeholder={t('Enter an email address to receive a test message','输入用于接收连通性测试邮件的邮箱')} onChange={e=>{setTestRecipient(e.target.value);edited();}}/>
   </label>
   <div className="scholarly-inline-actions">
    <button type="button" className="button button-secondary" disabled={busy||!smtpHost||!mailFrom||!testRecipient.trim()} onClick={()=>check.mutate()}>{check.isPending?t('Sending test…','正在发送测试邮件…'):t('Send test email','发送测试邮件')}</button>
   </div>
  </div>

  <div className="settings-actions">
   <button className="button button-primary" disabled={busy} type="submit">{save.isPending?t('Saving…','正在保存…'):t('Save email settings','保存邮件配置')}</button>
   {emailEnabled&&<button className="button button-secondary" type="button" disabled={busy} onClick={()=>save.mutate(true)}>{t('Clear SMTP','清除邮件配置')}</button>}
  </div>
  {(save.error||check.error)&&<p role="alert">{(save.error||check.error)?.message}</p>}
  {notice&&<p role="status">{notice}</p>}
 </form>;
}
