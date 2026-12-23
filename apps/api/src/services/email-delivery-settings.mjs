import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {createAccountMailer} from './account-mailer.mjs';
import {normalizeEmail} from './account-security.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const fingerprint=text=>createHash('sha256').update(text).digest('hex');
const fail=message=>{throw Object.assign(new Error(message),{providerSettingsError:true});};

const MANAGED_KEYS=[
 'CHEMMIND_PUBLIC_URL',
 'CHEMMIND_SMTP_HOST',
 'CHEMMIND_SMTP_PORT',
 'CHEMMIND_SMTP_USER',
 'CHEMMIND_SMTP_PASSWORD',
 'CHEMMIND_MAIL_FROM'
];

export function normalizeEmailDeliveryInput(input){
 if(!input||typeof input!=='object')fail('请填写邮件服务配置。');
 const publicUrl=String(input.publicUrl||'').trim().replace(/\/+$/,'');
 const smtpHost=String(input.smtpHost||'').trim();
 const smtpPort=Number(input.smtpPort||587);
 const smtpUser=String(input.smtpUser||'').trim();
 const smtpPassword=typeof input.smtpPassword==='string'?input.smtpPassword.trim():'';
 const mailFrom=String(input.mailFrom||'').trim();

 let parsedUrl;
 try{parsedUrl=new URL(publicUrl);}catch{fail('平台访问地址无效，请填写完整 URL（如 https://chem.example.org 或 http://localhost:4173）。');}
 const validOrigin=parsedUrl.protocol==='https:'||(parsedUrl.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(parsedUrl.hostname));
 if(!validOrigin||parsedUrl.username||parsedUrl.password||parsedUrl.search||parsedUrl.hash||publicUrl.length>1000||/[\s"'`\\#]/.test(publicUrl)){
  fail('公网环境必须使用 HTTPS 平台地址（仅本机测试支持 http://localhost:4173），且不能包含查询参数或账号信息。');
 }
 if(!smtpHost||smtpHost.length>255||!/^[a-zA-Z0-9.-]+$/.test(smtpHost))fail('请填写有效的 SMTP 服务器地址（如 smtpdm.aliyun.com 或 smtp.gmail.com）。');
 if(!Number.isInteger(smtpPort)||smtpPort<1||smtpPort>65535)fail('SMTP 端口需为 1–65535 的整数（推荐 465 或 587）。');
 if(smtpUser&&(smtpUser.length>320||/[\r\n"'`\\#]/.test(smtpUser)))fail('SMTP 发信账号格式无效。');
 if(smtpPassword&&(smtpPassword.length>2048||/[\r\n"'`\\#]/.test(smtpPassword)))fail('SMTP 密码/授权码格式无效，请粘贴单行密钥。');
 if(!mailFrom||mailFrom.length>320||/[\r\n"'`\\#]/.test(mailFrom)||!/@/.test(mailFrom)){
  fail('请填写有效的发件人显示格式，例如 ChemMind <noreply@example.org>。');
 }
 // Alibaba Cloud DirectMail requires Mail From address to match the authenticated SMTP user.
 const bracketMatch=mailFrom.match(/<([^<>]+)>/);
 const senderAddress=(bracketMatch?bracketMatch[1]:mailFrom).trim();
 try{normalizeEmail(senderAddress);}catch{fail('发件人地址中的邮箱格式无效，请使用如 ChemMind <noreply@example.org> 或直接填写邮箱。');}
 if(/aliyun\.com$/i.test(smtpHost)&&smtpUser&&senderAddress.toLowerCase()!==smtpUser.toLowerCase()){
  fail('阿里云邮件推送要求“发件人地址”内的邮箱必须与“SMTP 发信账号”完全一致。');
 }
 return {
  revision:typeof input.revision==='string'?input.revision:'',
  publicUrl:parsedUrl.origin,
  smtpHost,
  smtpPort,
  smtpUser,
  smtpPassword,
  mailFrom
 };
}

export function createEmailDeliverySettings({
 directory=process.env.AUTO_R_PUBLIC_SETTINGS_DIR||root,
 environment=process.env,
 transportFactory=nodemailer.createTransport,
 applyLive=environment===process.env
}={}){
 const filename=path.join(directory,'.env');
 const read=()=>{
  if(fs.existsSync(filename)&&fs.lstatSync(filename).isSymbolicLink())fail('配置文件为符号链接，无法在设置中修改。');
  const text=fs.existsSync(filename)?fs.readFileSync(filename,'utf8'):'';
  return {text,values:parseEnv(text),revision:fingerprint(text)};
 };
 const savedValues=record=>({
  publicUrl:record.values.CHEMMIND_PUBLIC_URL||environment.CHEMMIND_PUBLIC_URL||'http://localhost:4173',
  smtpHost:record.values.CHEMMIND_SMTP_HOST||environment.CHEMMIND_SMTP_HOST||'',
  smtpPort:Number(record.values.CHEMMIND_SMTP_PORT||environment.CHEMMIND_SMTP_PORT||465),
  smtpUser:record.values.CHEMMIND_SMTP_USER||environment.CHEMMIND_SMTP_USER||'',
  mailFrom:record.values.CHEMMIND_MAIL_FROM||environment.CHEMMIND_MAIL_FROM||''
 });
 const savedPassword=record=>record.values.CHEMMIND_SMTP_PASSWORD||environment.CHEMMIND_SMTP_PASSWORD||'';
 const status=()=>{
  const record=read();
  const current=savedValues(record);
  const password=savedPassword(record);
  const probeEnv={
   CHEMMIND_PUBLIC_URL:current.publicUrl,
   CHEMMIND_SMTP_HOST:current.smtpHost,
   CHEMMIND_SMTP_PORT:String(current.smtpPort),
   CHEMMIND_SMTP_USER:current.smtpUser,
   CHEMMIND_SMTP_PASSWORD:password,
   CHEMMIND_MAIL_FROM:current.mailFrom
  };
  return {
   ...current,
   revision:record.revision,
   passwordConfigured:Boolean(password),
   emailEnabled:createAccountMailer(probeEnv,transportFactory).ready(),
   restartRequired:!applyLive
  };
 };

 return {
  status,
  save(input){
   const record=read();
   if(input?.clear===true){
    if(input.revision!==record.revision)fail('配置已变化，请重新打开设置后再操作。');
    const lines=record.text.split(/\r?\n/).filter(line=>!MANAGED_KEYS.some(name=>new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)));
    const prefix=lines.join('\n').replace(/\n*$/,'');
    const text=prefix?`${prefix}\n`:'';
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    const temp=path.join(directory,`.env.${randomUUID()}.tmp`);
    try{fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});fs.renameSync(temp,filename);}
    catch{if(fs.existsSync(temp))fs.unlinkSync(temp);fail('无法保存邮件服务配置，请检查文件权限。');}
    if(applyLive){for(const key of MANAGED_KEYS)delete environment[key];}
    return status();
   }
   const next=normalizeEmailDeliveryInput(input);
   if(next.revision!==record.revision)fail('配置已变化，请重新打开设置后再保存。');
   const current=savedValues(record);
   const hostChanged=Boolean(current.smtpHost)&&next.smtpHost!==current.smtpHost;
   const userChanged=Boolean(current.smtpUser)&&next.smtpUser!==current.smtpUser;
   if((hostChanged||userChanged)&&next.smtpUser&&!next.smtpPassword){
    fail('更换 SMTP 服务器或发信账号时，请重新填写对应的 SMTP 密码/授权码。');
   }
   const effectivePassword=next.smtpPassword||savedPassword(record);
   const updates={
    CHEMMIND_PUBLIC_URL:next.publicUrl,
    CHEMMIND_SMTP_HOST:next.smtpHost,
    CHEMMIND_SMTP_PORT:String(next.smtpPort),
    CHEMMIND_SMTP_USER:next.smtpUser,
    ...(effectivePassword?{CHEMMIND_SMTP_PASSWORD:effectivePassword}:{}),
    CHEMMIND_MAIL_FROM:next.mailFrom
   };
   const lines=record.text.split(/\r?\n/).filter(line=>!MANAGED_KEYS.some(name=>new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)));
   const prefix=lines.join('\n').replace(/\n*$/,'');
   const text=(prefix?`${prefix}\n`:'')+Object.entries(updates).map(([k,v])=>`${k}=${v}`).join('\n')+'\n';
   fs.mkdirSync(directory,{recursive:true,mode:0o700});
   const temp=path.join(directory,`.env.${randomUUID()}.tmp`);
   try{fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});fs.renameSync(temp,filename);}
   catch{if(fs.existsSync(temp))fs.unlinkSync(temp);fail('无法保存邮件服务配置，请检查文件权限。');}
   if(applyLive){
    for(const key of MANAGED_KEYS)delete environment[key];
    Object.assign(environment,updates);
   }
   return status();
  },
  async check(input){
   const record=read();
   const next=normalizeEmailDeliveryInput(input);
   if(next.revision&&next.revision!==record.revision)fail('配置已变化，请重新打开设置后再测试。');
   let recipient;
   try{recipient=normalizeEmail(input?.testRecipient);}catch{fail('请填写有效的测试收件人邮箱地址。');}
   const current=savedValues(record);
   const effectivePassword=next.smtpPassword||savedPassword(record);
   if(next.smtpUser&&!effectivePassword)fail('请填写 SMTP 密码或授权码后再发送测试邮件。');
   const probeEnv={
    CHEMMIND_PUBLIC_URL:next.publicUrl,
    CHEMMIND_SMTP_HOST:next.smtpHost,
    CHEMMIND_SMTP_PORT:String(next.smtpPort),
    CHEMMIND_SMTP_USER:next.smtpUser,
    CHEMMIND_SMTP_PASSWORD:effectivePassword,
    CHEMMIND_MAIL_FROM:next.mailFrom
   };
   const mailer=createAccountMailer(probeEnv,transportFactory);
   const lang=String(input?.language||'zh').toLowerCase().startsWith('en')?'en':'zh';
   try{
    await mailer.sendProbe({email:recipient,language:lang});
   }catch{
    fail(lang==='en'?`Test email failed: check SMTP host (${next.smtpHost}:${next.smtpPort}), credentials and sender authorization.`:`测试邮件发送失败：请核对 SMTP 服务器（${next.smtpHost}:${next.smtpPort}）、账号密码及发信域名授权。`);
   }
   const saveRequired=current.publicUrl!==next.publicUrl||current.smtpHost!==next.smtpHost||current.smtpPort!==next.smtpPort||current.smtpUser!==next.smtpUser||current.mailFrom!==next.mailFrom||Boolean(next.smtpPassword&&next.smtpPassword!==savedPassword(record));
   return {
    ok:true,
    recipient,
    saveRequired,
    message:lang==='en'
     ?(saveRequired?'Test email sent! Click "Save email settings" to activate registration and recovery emails.':'Test email sent. Email registration and recovery are active (check spam if not in inbox).')
     :(saveRequired?'测试邮件已发送成功！请点击“保存邮件配置”以正式启用注册与找回密码发信。':'测试邮件已发送成功，邮件注册与找回密码服务已就绪（如未收到请检查垃圾邮件箱）。')
   };
  }
 };
}

export const emailDeliverySettings=createEmailDeliverySettings();
