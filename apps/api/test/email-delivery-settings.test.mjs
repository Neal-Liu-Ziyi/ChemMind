import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {createEmailDeliverySettings,normalizeEmailDeliveryInput} from '../src/services/email-delivery-settings.mjs';
import {handleProviderSettings} from '../src/routes/provider-settings-routes.mjs';

function fixture(t,sendMail=async()=>({accepted:['probe@example.org'],rejected:[]}),options={}){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auto-r-email-settings-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const environment={};
 let transportConfig,lastMail;
 const transportFactory=cfg=>{
  transportConfig=cfg;
  return {sendMail:async msg=>{lastMail=msg;return sendMail(msg,cfg);}};
 };
 return {
  directory,
  environment,
  getTransport:()=>transportConfig,
  getLastMail:()=>lastMail,
  service:createEmailDeliverySettings({directory,environment,transportFactory,applyLive:true,...options})
 };
}

test('email delivery settings persist Aliyun DirectMail SSL config, apply live and redact passwords',async t=>{
 const {directory,environment,getTransport,getLastMail,service}=fixture(t);
 const before=service.status();
 assert.equal(before.emailEnabled,false);
 assert.equal(before.passwordConfigured,false);

 const saved=service.save({
  revision:before.revision,
  publicUrl:'https://chem.example.org/',
  smtpHost:'smtpdm.aliyun.com',
  smtpPort:465,
  smtpUser:'noreply@mail.example.org',
  smtpPassword:'aliyun-smtp-secret-999',
  mailFrom:'ChemMind <noreply@mail.example.org>'
 });
 assert.equal(saved.emailEnabled,true);
 assert.equal(saved.passwordConfigured,true);
 assert.equal(saved.publicUrl,'https://chem.example.org');
 assert.equal(saved.smtpPort,465);
 assert.ok(!JSON.stringify(saved).includes('aliyun-smtp-secret-999'));
 assert.equal(environment.CHEMMIND_SMTP_HOST,'smtpdm.aliyun.com');
 assert.equal(environment.CHEMMIND_SMTP_PORT,'465');
 assert.equal(environment.CHEMMIND_SMTP_PASSWORD,'aliyun-smtp-secret-999');

 const filename=path.join(directory,'.env');
 assert.equal(fs.statSync(filename).mode&0o777,0o600);
 assert.equal(parseEnv(fs.readFileSync(filename,'utf8')).CHEMMIND_SMTP_HOST,'smtpdm.aliyun.com');

 const probe=await service.check({
  ...saved,
  smtpPassword:'',
  testRecipient:'ops@example.org'
 });
 assert.equal(probe.ok,true);
 assert.equal(probe.saveRequired,false);
 assert.equal(getTransport().secure,true);
 assert.equal(getTransport().port,465);
 assert.equal(getTransport().auth.user,'noreply@mail.example.org');
 assert.equal(getTransport().auth.pass,'aliyun-smtp-secret-999');
 assert.deepEqual(getLastMail().to,{address:'ops@example.org'});

 const cleared=service.save({revision:saved.revision,clear:true});
 assert.equal(cleared.emailEnabled,false);
 assert.equal(cleared.passwordConfigured,false);
 assert.equal(environment.CHEMMIND_SMTP_PASSWORD,undefined);
});

test('Aliyun DirectMail sender mismatch, unsafe origins and header injection are rejected',()=>{
 assert.throws(()=>normalizeEmailDeliveryInput({
  publicUrl:'https://chem.example.org',
  smtpHost:'smtpdm.aliyun.com',
  smtpPort:465,
  smtpUser:'noreply@mail.example.org',
  smtpPassword:'secret',
  mailFrom:'ChemMind <different@mail.example.org>'
 }),/完全一致/);

 assert.throws(()=>normalizeEmailDeliveryInput({
  publicUrl:'http://public.example.org',
  smtpHost:'smtp.gmail.com',
  smtpPort:587,
  smtpUser:'u@gmail.com',
  smtpPassword:'secret',
  mailFrom:'ChemMind <u@gmail.com>'
 }),/HTTPS/);

 assert.throws(()=>normalizeEmailDeliveryInput({
  publicUrl:'http://localhost:4173',
  smtpHost:'smtp.gmail.com',
  smtpPort:587,
  smtpUser:'u@gmail.com',
  smtpPassword:'bad\nINJECT=1',
  mailFrom:'ChemMind <u@gmail.com>'
 }));
});

test('email delivery route checks same-origin and never leaks SMTP password on save or delivery failure',async t=>{
 const {service}=fixture(t,async()=>{throw new Error('smtp auth secret-pass-leak');});
 await assert.rejects(
  service.check({
   revision:service.status().revision,
   publicUrl:'http://localhost:4173',
   smtpHost:'smtp.gmail.com',
   smtpPort:587,
   smtpUser:'test@gmail.com',
   smtpPassword:'secret-pass-leak',
   mailFrom:'ChemMind <test@gmail.com>',
   testRecipient:'me@gmail.com'
  }),
  err=>/测试邮件发送失败/.test(err.message)&&!err.message.includes('secret-pass-leak')
 );

 let code,body;
 const res={writeHead:v=>{code=v;},end:v=>{body=JSON.parse(v);}};
 const req={
  method:'POST',
  headers:{host:'localhost:4173',origin:'https://evil.example','content-type':'application/json'},
  async *[Symbol.asyncIterator](){
   yield Buffer.from(JSON.stringify({
    revision:service.status().revision,
    publicUrl:'http://localhost:4173',
    smtpHost:'smtp.gmail.com',
    smtpPort:587,
    smtpUser:'test@gmail.com',
    smtpPassword:'app-password-1234',
    mailFrom:'ChemMind <test@gmail.com>'
   }));
  }
 };
 await handleProviderSettings(req,res,new URL('http://localhost/api/settings/email-delivery'),undefined,undefined,service);
 assert.equal(code,403);
 req.headers.origin='http://localhost:4173';
 await handleProviderSettings(req,res,new URL('http://localhost/api/settings/email-delivery'),undefined,undefined,service);
 assert.equal(code,200);
 assert.equal(body.emailEnabled,true);
 assert.equal(body.smtpPassword,undefined);
});
