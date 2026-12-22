import nodemailer from 'nodemailer';
import {accountError} from './account-security.mjs';

export function createAccountMailer(env=process.env,transportFactory=nodemailer.createTransport){
 let transport;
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
 return {
  ready(){try{configuration();return true;}catch{return false;}},
  assertReady(){configuration();},
  async send({email,token,purpose}){
   const {host,from,url,port}=configuration();
   // Use a trusted configured origin; tokens stay in the fragment, out of HTTP logs.
   url.pathname='/v2/';url.hash=new URLSearchParams({'account-action':purpose,token}).toString();
   const labels={register:'完成注册 / Complete registration',bind:'验证邮箱 / Verify email',reset:'重置密码 / Reset password'};
   const minutes=purpose==='reset'?15:30;
   transport??=transportFactory({host,port,secure:port===465,requireTLS:port!==465,auth:env.CHEMMIND_SMTP_USER?{user:env.CHEMMIND_SMTP_USER,pass:env.CHEMMIND_SMTP_PASSWORD}:undefined,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});
   try{
    const result=await transport.sendMail({from,to:{address:email},subject:`ChemMind · ${labels[purpose]}`,text:`${labels[purpose]}\n\n${url.href}\n\n链接 ${minutes} 分钟内有效，只能使用一次。注册时请在打开的页面设置您自己的密码。若非本人操作，请忽略此邮件。\nThis link expires in ${minutes} minutes and can be used once. For registration, choose your own password on the page. If you did not request this, ignore this email.`});
    if(result.rejected?.length||!result.accepted?.length)throw Error('Not accepted');
   }catch{throw accountError('EMAIL_DELIVERY_FAILED',503);}
  }
 };
}
