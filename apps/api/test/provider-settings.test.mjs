import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {createProviderSettings,normalizeProviderInput} from '../src/services/provider-settings.mjs';
import {handleProviderSettings} from '../src/routes/provider-settings-routes.mjs';
const probeResponse=(output={probeId:'auto-r-provider-probe-v1',status:'ok'})=>Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(output)}]}]});
function fixture(t,fetcher,options={}){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auto-r-provider-settings-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));fs.writeFileSync(path.join(directory,'.env'),'# keep\nUNRELATED=value\nMODELING_AI_BASE_URL=https://old.example/v1\nMODELING_AI_MODEL=old-model\nMODELING_AI_API_KEY=old-test-key\n');return {directory,service:createProviderSettings({directory,environment:{},fetcher,readKeychain:()=>'',recordVerification:async()=>({evaluationId:'test-evaluation'}),...options})};}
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
 let request;const {directory,service}=fixture(t,async(url,options)=>{request={url,options};return probeResponse();});
 fs.writeFileSync(path.join(directory,'.env'),'MODELING_AI_BASE_URL=https://old.example/v1\nMODELING_AI_MODEL=model\n');fs.writeFileSync(path.join(directory,'openai_key.txt'),'fallback-test-key\n');
 const saved=service.status();assert.equal(saved.keyConfigured,true);
 assert.throws(()=>service.save({...saved,baseUrl:'https://other.example'}),/重新填写/);
 await assert.rejects(service.check({...saved,baseUrl:'https://other.example'}),/重新填写/);assert.equal(request,undefined);
 const checked=await service.check(saved);assert.equal(checked.ok,true);assert.equal(checked.verified,'chat-adapter');assert.equal(checked.chatReady,false);assert.equal(request.url,'https://old.example/v1/responses');assert.equal(request.options.method,'POST');const body=JSON.parse(request.options.body);assert.equal(body.text.format.type,'json_schema');assert.equal(body.text.format.strict,true);assert.equal(body.store,false);assert.equal(body.max_output_tokens,512);assert.equal(request.options.headers.Authorization,'Bearer fallback-test-key');assert.equal(request.options.redirect,'error');assert.ok(!JSON.stringify(checked).includes('fallback-test-key'));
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
test('chat verification records the selected binding without secrets and distinguishes saved versus running settings',async t=>{
 const recorded=[];const environment={MODELING_AI_BASE_URL:'https://old.example/v1',MODELING_AI_MODEL:'old-model',MODELING_AI_API_KEY:'old-test-key',AUTO_R_ENABLE_MODEL_ADAPTER:'true'};
 const {service}=fixture(t,async()=>probeResponse(),{environment,recordVerification:async input=>{recorded.push(input);return {evaluationId:'receipt-1'};}});
 const result=await service.check(service.status());assert.equal(result.chatReady,true);assert.equal(result.evaluationId,'receipt-1');assert.equal(recorded[0].keySource,'environment');assert.ok(!JSON.stringify(recorded).includes('old-test-key'));assert.match(recorded[0].responseHash,/^sha256:/);
 const changed=await service.check({...service.status(),baseUrl:'https://new.example',model:'new-model',apiKey:'new-key'});assert.equal(changed.chatReady,false);assert.equal(changed.restartRequired,true);assert.equal(changed.saveRequired,true);assert.equal(recorded[1].baseUrl,'https://new.example');
});
test('plain OK, incorrect structured results, storage failures and concurrent edits cannot produce chat-ready success',async t=>{
 for(const output of ['OK',{probeId:'wrong',status:'ok'},{probeId:'auto-r-provider-probe-v1',status:'ok',extra:true}]){let recorded=false;const {service}=fixture(t,async()=>probeResponse(output),{recordVerification:async()=>{recorded=true;}});await assert.rejects(service.check(service.status()),/结构化/);assert.equal(recorded,false);}
 const failed=fixture(t,async()=>probeResponse(),{recordVerification:async()=>{throw new Error('secret-database-details');}});await assert.rejects(failed.service.check(failed.service.status()),/验证记录保存失败/);
 let current;const {service}=fixture(t,async()=>{current.save({...current.status(),model:'changed'});return probeResponse();});current=service;await assert.rejects(service.check(service.status()),/检查期间已变化/);
});
test('settings verification writes the exact version required by the configured chat registry',async()=>{
 const {recordSettingsVerification}=await import('../src/services/provider-settings-verification.mjs');const {configuredProviderProfile}=await import('../src/services/configured-provider-profile.mjs');let profile,evaluation;
 const input={baseUrl:'https://new.example',model:'model',keySource:'environment',requestHash:'sha256:r',responseHash:'sha256:s'};
 await recordSettingsVerification(input,{register:async p=>{profile=p;},record:async e=>{evaluation=e;return {evaluation:{id:'test'}};}});
 assert.deepEqual(profile,configuredProviderProfile({...input,status:'configured',executionEnabled:true},false));assert.equal(evaluation.profileVersion,2);assert.equal(evaluation.profileHash,profile.profileHash);assert.equal(evaluation.status,'passed');assert.equal(configuredProviderProfile({...input,status:'configured',executionEnabled:true},true).version,3);
});
test('isolated user workspace ignores host environment/fallbacks and applies saved Model API live without restart',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auto-r-isolated-provider-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 fs.writeFileSync(path.join(directory,'openai_key.txt'),'host-fallback-should-not-leak\n');
 const environment={AUTO_R_WORKSPACE_CHILD:'1',AUTO_R_USER_SETTINGS_DIR:directory};
 const service=createProviderSettings({directory,environment,allowHostFallbacks:false,applyLive:true});
 const initial=service.status();
 assert.equal(initial.keyConfigured,false);
 assert.equal(initial.baseUrl,'');
 assert.equal(initial.restartRequired,false);
 const saved=service.save({revision:initial.revision,baseUrl:'https://user-own.example/v1',model:'user-gpt',apiKey:'user-own-key'});
 assert.equal(saved.keyConfigured,true);
 assert.equal(saved.restartRequired,false);
 assert.equal(environment.MODELING_AI_BASE_URL,'https://user-own.example/v1');
 assert.equal(environment.MODELING_AI_MODEL,'user-gpt');
 assert.equal(environment.MODELING_AI_API_KEY,'user-own-key');
 const cleared=service.save({revision:saved.revision,clear:true});
 assert.equal(cleared.keyConfigured,false);
 assert.equal(cleared.baseUrl,'');
 assert.equal(environment.MODELING_AI_API_KEY,undefined);
});
test('SSRF guard blocks loopback, private, cloud metadata (169.254.169.254 & 100.100.100.200) and DNS rebinding',async t=>{
 for(const blocked of [
  'https://127.0.0.1/v1',
  'https://localhost:8443/v1',
  'https://10.0.0.5/v1',
  'https://192.168.1.10/v1',
  'https://169.254.169.254/latest/meta-data',
  'https://100.100.100.200/latest/meta-data',
  'https://[::1]/v1',
  'https://service.local/v1'
 ]){
  assert.throws(()=>normalizeProviderInput({baseUrl:blocked,model:'gpt-4o'}),/内网|保留|HTTPS/);
 }
 let fetched=false;
 const {service}=fixture(t,async()=>{fetched=true;return probeResponse();},{
  egressAuthorizer:async()=>{throw Object.assign(new Error('DNS resolved to 100.100.100.200'),{code:'EGRESS_RESOLVED_ADDRESS_FORBIDDEN'});}
 });
 await assert.rejects(service.check(service.status()),/内网|云元数据/);
 assert.equal(fetched,false);
});
