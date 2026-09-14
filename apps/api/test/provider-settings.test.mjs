import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {createProviderSettings,normalizeProviderInput} from '../src/services/provider-settings.mjs';
import {handleProviderSettings} from '../src/routes/provider-settings-routes.mjs';
function fixture(t,fetcher){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auto-r-provider-settings-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));fs.writeFileSync(path.join(directory,'.env'),'# keep\nUNRELATED=value\nMODELING_AI_BASE_URL=https://old.example/v1\nMODELING_AI_MODEL=old-model\nMODELING_AI_API_KEY=old-test-key\n');return {directory,service:createProviderSettings({directory,environment:{},fetcher,readKeychain:()=>''})};}
test('settings persist atomically, preserve unrelated configuration, redact secrets and reject stale writes',t=>{
 const {directory,service}=fixture(t),before=service.status();assert.equal(before.keyConfigured,true);assert.ok(!JSON.stringify(before).includes('old-test-key'));
 const saved=service.save({...before,baseUrl:'https://new.example/custom/',model:'model-2',apiKey:'new-test-key'});
 assert.equal(saved.baseUrl,'https://new.example/custom');assert.equal(saved.restartRequired,true);assert.ok(!JSON.stringify(saved).includes('new-test-key'));
 const filename=path.join(directory,'.env'),text=fs.readFileSync(filename,'utf8');assert.match(text,/# keep/);assert.equal(parseEnv(text).UNRELATED,'value');assert.equal(parseEnv(text).MODELING_AI_API_KEY,'new-test-key');assert.equal(fs.statSync(filename).mode&0o777,0o600);
 assert.throws(()=>service.save({...before,model:'stale'}),/配置已变化/);
 const reopened=createProviderSettings({directory,environment:{}});assert.deepEqual(reopened.status(),saved);
 reopened.save({...saved,model:'model-3',apiKey:''});assert.equal(parseEnv(fs.readFileSync(filename,'utf8')).MODELING_AI_API_KEY,'new-test-key');
});
test('fallback key is recognized; destination changes cannot reuse it and connection checks reveal no body',async t=>{
 let request;const {directory,service}=fixture(t,async(url,options)=>{request={url,options};return Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'secret provider body'}]}]});});
 fs.writeFileSync(path.join(directory,'.env'),'MODELING_AI_BASE_URL=https://old.example/v1\nMODELING_AI_MODEL=model\n');fs.writeFileSync(path.join(directory,'openai_key.txt'),'fallback-test-key\n');
 const saved=service.status();assert.equal(saved.keyConfigured,true);
 assert.throws(()=>service.save({...saved,baseUrl:'https://other.example'}),/重新填写/);
 await assert.rejects(service.check({...saved,baseUrl:'https://other.example'}),/重新填写/);assert.equal(request,undefined);
 const checked=await service.check(saved);assert.equal(checked.ok,true);assert.equal(checked.verified,'model-generation');assert.equal(request.url,'https://old.example/v1/responses');assert.equal(request.options.method,'POST');assert.deepEqual(JSON.parse(request.options.body),{model:'model',input:'Reply with OK only.',max_output_tokens:512,store:false,stream:false});assert.equal(request.options.headers.Authorization,'Bearer fallback-test-key');assert.equal(request.options.redirect,'error');assert.ok(!JSON.stringify(checked).includes('secret provider body'));
});
test('HTTP success alone is not a generation pass and errors remain actionable without response leakage',async t=>{
 for(const body of [{data:[{id:'model'}]},{status:'completed',output:[]},{status:'incomplete',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'partial'}]}]},{status:'failed',error:{message:'secret'}},'<html>OK</html>']){
  const {service}=fixture(t,async()=>new Response(typeof body==='string'?body:JSON.stringify(body)));
  await assert.rejects(service.check(service.status()),error=>error.providerSettingsError&&!error.message.includes('secret'));
 }
 for(const [status,pattern] of [[401,/认证/],[403,/认证/],[404,/模型或生成接口/],[429,/额度/],[500,/HTTP 500/]]){
  const {service}=fixture(t,async()=>new Response('secret-provider-error',{status}));await assert.rejects(service.check(service.status()),error=>pattern.test(error.message)&&!error.message.includes('secret'));
 }
 const {service}=fixture(t,async()=>new Response('x'.repeat(65537)));await assert.rejects(service.check(service.status()),/响应过大/);
});
test('input rejects config injection and connection failures never echo provider secrets',async t=>{
 for(const baseUrl of ['http://example.com','https://user:pass@example.com','https://example.com?key=secret','https://example.com/#secret','https://example.com/\nBAD=1'])assert.throws(()=>normalizeProviderInput({baseUrl,model:'model'}));
 assert.throws(()=>normalizeProviderInput({baseUrl:'https://example.com',model:'model\nEVIL=true'}));
 assert.throws(()=>normalizeProviderInput({baseUrl:'https://example.com',model:'model',apiKey:'key\nEVIL=true'}));
 const {service}=fixture(t,async()=>{throw new Error('secret-token');});await assert.rejects(service.check(service.status()),error=>!error.message.includes('secret-token')&&/连接失败/.test(error.message));
});
test('provider settings route rejects foreign origins and returns no credential field',async t=>{
 const {service}=fixture(t);let code,body;
 const res={writeHead:value=>{code=value;},end:value=>{body=JSON.parse(value);}};
 const req={method:'POST',headers:{host:'localhost:4173',origin:'https://foreign.example','content-type':'application/json'},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(service.status()));}};
 await handleProviderSettings(req,res,new URL('http://localhost/api/settings/model-provider'),service);assert.equal(code,403);
 await handleProviderSettings({...req,method:'GET'},res,new URL('http://localhost/api/settings/model-provider'),service);assert.equal(code,200);assert.equal(body.apiKey,undefined);
 req.headers.origin='http://localhost:4173';await handleProviderSettings(req,res,new URL('http://localhost/api/settings/model-provider'),service);assert.equal(code,200);assert.equal(body.apiKey,undefined);
});
