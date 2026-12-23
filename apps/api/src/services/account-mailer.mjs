import nodemailer from 'nodemailer';
import {accountError} from './account-security.mjs';

function escapeHtml(value=''){
 return String(value)
  .replaceAll('&','&amp;')
  .replaceAll('<','&lt;')
  .replaceAll('>','&gt;')
  .replaceAll('"','&quot;')
  .replaceAll("'",'&#39;');
}

function normalizeMailLanguage(language){
 return String(language||'').trim().toLowerCase().startsWith('zh')?'zh':'en';
}

function buildBrandCardHtml({lang,heading,intro,ctaLabel,actionUrl,note,footerIgnore,platformLabel}){
 const brandSubtitle=lang==='zh'?'AI 化学研究 · 独立研究空间':'AI Chemistry Research · Private Research Workspace';
 const fallbackLabel=lang==='zh'
  ?'如果按钮无法点击，请复制以下链接到浏览器打开：'
  :'If the button above does not work, copy and paste this link into your browser:';
 const safeUrl=actionUrl?escapeHtml(actionUrl):'';
 return `<!doctype html>
<html lang="${lang==='zh'?'zh-CN':'en'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background-color:#eef1ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#17211d;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #d4dad6;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background-color:#16211d;padding:18px 24px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="width:36px;height:36px;border-radius:8px;background-color:#223029;border:1px solid #3d4d45;text-align:center;vertical-align:middle;color:#66d9b8;font-size:16px;font-weight:700;">&#9879;</td>
            <td style="padding-left:12px;vertical-align:middle;">
              <div style="color:#f8faf9;font-size:16px;font-weight:700;line-height:1.25;">ChemMind</div>
              <div style="color:#aebbb4;font-size:12px;line-height:1.3;margin-top:2px;">${escapeHtml(brandSubtitle)}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 24px 22px;">
        <h1 style="margin:0 0 14px 0;font-size:18px;font-weight:700;line-height:1.35;color:#17211d;">${escapeHtml(heading)}</h1>
        <p style="margin:0 0 22px 0;font-size:14px;line-height:1.65;color:#22302a;">${escapeHtml(intro)}</p>
        ${safeUrl&&ctaLabel?`<div style="margin:0 0 22px 0;">
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#087f63;color:#ffffff;text-decoration:none;padding:11px 22px;border-radius:6px;font-size:14px;font-weight:600;">${escapeHtml(ctaLabel)}</a>
        </div>`:''}
        <div style="background-color:#f7f9f8;border:1px solid #e1e7e3;border-radius:6px;padding:12px 14px;${safeUrl?'margin-bottom:18px;':''}">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#33423b;">${escapeHtml(note)}</p>
        </div>
        ${safeUrl?`<div style="border-top:1px solid #e6ece8;padding-top:14px;">
          <p style="margin:0 0 6px 0;font-size:12px;color:#647069;">${escapeHtml(fallbackLabel)}</p>
          <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;color:#087f63;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">${safeUrl}</p>
        </div>`:''}
      </td>
    </tr>
    <tr>
      <td style="background-color:#f7f9f8;border-top:1px solid #e6ece8;padding:12px 24px;font-size:12px;line-height:1.5;color:#647069;">
        <span>${escapeHtml(footerIgnore)}</span> &middot; <span>${escapeHtml(platformLabel)}</span>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPurposeContent({purpose,lang,minutes,actionUrl,username=''}){
 const cleanUser=String(username||'').trim();
 if(lang==='zh'){
  const copy={
   register:{
    subject:'ChemMind · 完成账号注册',
    heading:'欢迎注册 ChemMind 独立研究空间',
    intro:`您正在申请创建 ChemMind 账号${cleanUser?`（用户名：${cleanUser}）`:''}。请点击下方按钮验证邮箱所有权并设置您的登录密码：`,
    cta:'设置密码并完成注册',
    note:`该注册链接 ${minutes} 分钟内有效，且只能使用一次。每个账号拥有独立隔离的研究项目、文献与 API 空间。`
   },
   bind:{
    subject:'ChemMind · 验证绑定邮箱',
    heading:'确认绑定您的 ChemMind 安全邮箱',
    intro:`您正在为 ChemMind 账号${cleanUser?`（${cleanUser}）`:''}绑定或更换安全邮箱。确认后该邮箱可用于找回密码，完成后需重新登录：`,
    cta:'确认绑定此邮箱',
    note:`该验证链接 ${minutes} 分钟内有效，且只能使用一次。在完成确认前，您原有的邮箱设置保持不变。`
   },
   reset:{
    subject:'ChemMind · 重置登录密码',
    heading:'重置您的 ChemMind 登录密码',
    intro:`我们收到了您 ChemMind 账号${cleanUser?`（${cleanUser}）`:''}的密码重置请求。请点击下方按钮设置新密码（原有研究项目与数据均完整保留）：`,
    cta:'重置登录密码',
    note:`为保障安全，密码重置链接 ${minutes} 分钟内有效，且只能使用一次。重置成功后，其他已登录设备将自动退出。`
   }
  }[purpose];
  const footerIgnore='若非本人操作，请直接忽略此邮件。';
  const text=`${copy.heading}\n\n${copy.intro}\n\n${actionUrl}\n\n${copy.note}\n${footerIgnore}`;
  const html=buildBrandCardHtml({lang,heading:copy.heading,intro:copy.intro,ctaLabel:copy.cta,actionUrl,note:copy.note,footerIgnore,platformLabel:'ChemMind 科研平台'});
  return {subject:copy.subject,text,html};
 }

 const copy={
  register:{
   subject:'ChemMind · Complete your registration',
   heading:'Welcome to your ChemMind workspace',
   intro:`You requested a new ChemMind account${cleanUser?` (username: ${cleanUser})`:''}. Select the button below to verify your email address and choose your password:`,
   cta:'Set password & complete registration',
   note:`This registration link expires in ${minutes} minutes and can be used once. Your projects, literature and API credentials remain strictly isolated.`
  },
  bind:{
   subject:'ChemMind · Verify your email address',
   heading:'Confirm your ChemMind recovery email',
   intro:`You requested to bind this email address to your ChemMind account${cleanUser?` (${cleanUser})`:''}. Once confirmed, it can be used for password recovery and you will be asked to sign in again:`,
   cta:'Confirm email address',
   note:`This verification link expires in ${minutes} minutes and can be used once. Your existing email setting remains unchanged until confirmation.`
  },
  reset:{
   subject:'ChemMind · Reset your password',
   heading:'Reset your ChemMind password',
   intro:`We received a password reset request for your ChemMind account${cleanUser?` (${cleanUser})`:''}. Select the button below to choose a new password (all research records are preserved):`,
   cta:'Reset password',
   note:`This link expires in ${minutes} minutes and can be used once. Existing browser sessions will be signed out upon completion.`
  }
 }[purpose];
 const footerIgnore='If you did not request this email, please ignore it.';
 const text=`${copy.heading}\n\n${copy.intro}\n\n${actionUrl}\n\n${copy.note}\n${footerIgnore}`;
 const html=buildBrandCardHtml({lang,heading:copy.heading,intro:copy.intro,ctaLabel:copy.cta,actionUrl,note:copy.note,footerIgnore,platformLabel:'ChemMind Research Platform'});
 return {subject:copy.subject,text,html};
}

export function createAccountMailer(env=process.env,transportFactory=nodemailer.createTransport){
 let transport,transportSignature='';
 function configuration(){
  const {CHEMMIND_SMTP_HOST:host,CHEMMIND_MAIL_FROM:from,CHEMMIND_PUBLIC_URL:base}=env;
  if(!host||!from||!base)throw accountError('EMAIL_NOT_CONFIGURED',503);
  let url;try{url=new URL(base);}catch{throw accountError('EMAIL_NOT_CONFIGURED',503);}
  if(url.username||url.password||url.search||url.hash||!(['https:'].includes(url.protocol)||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw accountError('EMAIL_NOT_CONFIGURED',503);
  if(/[\r\n]/.test(from))throw accountError('EMAIL_NOT_CONFIGURED',503);
  const port=Number(env.CHEMMIND_SMTP_PORT||587);
  if(!Number.isInteger(port)||port<1||port>65535)throw accountError('EMAIL_NOT_CONFIGURED',503);
  return {host,from,url,port};
 }
 function getTransport(host,port){
  const signature=JSON.stringify({host,port,user:env.CHEMMIND_SMTP_USER||'',pass:env.CHEMMIND_SMTP_PASSWORD||''});
  if(!transport||signature!==transportSignature){
   const loopback=['127.0.0.1','localhost','::1'].includes(host.toLowerCase());
   transport=transportFactory({host,port,secure:port===465,requireTLS:!loopback&&port!==465,ignoreTLS:loopback&&port!==465,auth:env.CHEMMIND_SMTP_USER?{user:env.CHEMMIND_SMTP_USER,pass:env.CHEMMIND_SMTP_PASSWORD}:undefined,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});
   transportSignature=signature;
  }
  return transport;
 }
 return {
  ready(){try{configuration();return true;}catch{return false;}},
  assertReady(){configuration();},
  async send({email,token,purpose,language='en',username=''}){
   const {host,from,url,port}=configuration();
   const lang=normalizeMailLanguage(language);
   // Use a trusted configured origin; tokens stay in the fragment, out of HTTP logs.
   url.pathname='/v2/';url.hash=new URLSearchParams({'account-action':purpose,token}).toString();
   const minutes=purpose==='reset'?15:30;
   const {subject,text,html}=buildPurposeContent({purpose,lang,minutes,actionUrl:url.href,username});
   const activeTransport=getTransport(host,port);
   try{
    const result=await activeTransport.sendMail({from,to:{address:email},subject,text,html});
    if(result.rejected?.length||!result.accepted?.length)throw Error('Not accepted');
   }catch{throw accountError('EMAIL_DELIVERY_FAILED',503);}
  },
  async sendProbe({email,language='zh'}){
   const {host,from,url,port}=configuration();
   const lang=normalizeMailLanguage(language);
   const subject=lang==='zh'?'ChemMind · 邮件服务连通性测试':'ChemMind · SMTP delivery test';
   const heading=lang==='zh'?'邮件推送服务配置成功':'Email delivery is configured and working';
   const intro=lang==='zh'
    ?'这是一封来自 ChemMind 的连通性测试邮件，说明当前 SMTP 发信配置工作正常，可正常用于账号注册与密码找回。'
    :'This test message confirms that ChemMind can deliver emails through your configured SMTP service for registration and password recovery.';
   const note=lang==='zh'?`当前配置的平台访问地址：${url.origin}`:`Configured platform URL: ${url.origin}`;
   const footerIgnore=lang==='zh'?'管理员连通性验证邮件':'Administrator connectivity verification';
   const text=`${heading}\n\n${intro}\n${note}`;
   const html=buildBrandCardHtml({lang,heading,intro,ctaLabel:'',actionUrl:'',note,footerIgnore,platformLabel:lang==='zh'?'ChemMind 科研平台':'ChemMind Research Platform'});
   const activeTransport=getTransport(host,port);
   try{
    const result=await activeTransport.sendMail({from,to:{address:email},subject,text,html});
    if(result.rejected?.length||!result.accepted?.length)throw Error('Not accepted');
   }catch{throw accountError('EMAIL_DELIVERY_FAILED',503);}
  }
 };
}
