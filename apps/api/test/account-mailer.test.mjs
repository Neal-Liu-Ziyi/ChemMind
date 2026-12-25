import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountMailer} from '../src/services/account-mailer.mjs';
import {normalizeEmail} from '../src/services/account-security.mjs';
const config={CHEMMIND_SMTP_HOST:'smtp.example.test',CHEMMIND_MAIL_FROM:'ChemMind <accounts@example.test>',CHEMMIND_PUBLIC_URL:'https://chem.example.test',CHEMMIND_SMTP_USER:'fixture',CHEMMIND_SMTP_PASSWORD:'fixture-only'};
test('email normalization keeps aliases distinct and rejects address-list injection',()=>{
 assert.equal(normalizeEmail(' User+lab@Example.com '),'user+lab@example.com');
 for(const email of ['','x','a@b.com\r\nBcc:x@y.com','A <a@b.com>','a@b.com,c@d.com'])assert.throws(()=>normalizeEmail(email),{code:'INVALID_EMAIL'});
});
test('mailer uses configured origin, fragment token, single-language HTML/text templates and encrypted SMTP',async()=>{
 let options,message;const mailer=createAccountMailer(config,o=>{options=o;return {sendMail:async m=>{message=m;return {accepted:['person@example.test'],rejected:[]};}};});
 assert.equal(mailer.ready(),true);await mailer.send({email:'person@example.test',purpose:'reset',token:'test-token',language:'en',username:'Neal'});
 assert.equal(options.requireTLS,true);assert.equal(options.port,587);assert.equal(options.auth.pass,'fixture-only');assert.equal(options.disableFileAccess,true);
 const url=new URL(message.text.match(/https:\/\/\S+/)[0]);assert.equal(url.origin,config.CHEMMIND_PUBLIC_URL);assert.equal(url.pathname,'/');assert.equal(url.search,'');assert.match(url.hash,/token=test-token/);assert.match(message.text,/15 minutes/);
 assert.equal(message.subject,'ChemMind · Reset your password');
 assert.match(message.html,/Reset your ChemMind password/);
 assert.match(message.html,/\(Neal\)/);
 assert.doesNotMatch(message.html,/重置您的/);
 assert.deepEqual(message.to,{address:'person@example.test'});

 await mailer.send({email:'person@example.test',purpose:'register',token:'zh-token',language:'zh',username:'Neal<script>'});
 assert.equal(message.subject,'ChemMind · 完成账号注册');
 assert.match(message.html,/欢迎注册 ChemMind 独立研究空间/);
 assert.match(message.html,/用户名：Neal&lt;script&gt;/);
 assert.doesNotMatch(message.html,/<script>/);
 assert.doesNotMatch(message.html,/Welcome to your ChemMind/);
});
test('missing or unsafe configuration is explicit and delivery errors contain no SMTP credentials',async()=>{
 for(const env of [{},{...config,CHEMMIND_PUBLIC_URL:'http://public.example.test'},{...config,CHEMMIND_PUBLIC_URL:'https://u:secret@example.test'},{...config,CHEMMIND_MAIL_FROM:'a@x.com\nBcc:x@y.com'}]){
  const m=createAccountMailer(env);assert.equal(m.ready(),false);assert.throws(()=>m.assertReady(),{code:'EMAIL_NOT_CONFIGURED'});
 }
 const m=createAccountMailer(config,()=>({sendMail:async()=>{throw Error('smtp password: secret');}}));
 await assert.rejects(m.send({email:'a@x.test',purpose:'bind',token:'test'}),e=>e.code==='EMAIL_DELIVERY_FAILED'&&!e.message.includes('secret'));
 const reject=createAccountMailer(config,()=>({sendMail:async()=>({accepted:[],rejected:['a@x.test']})}));
 await assert.rejects(reject.send({email:'a@x.test',purpose:'bind',token:'test'}),{code:'EMAIL_DELIVERY_FAILED'});
});
