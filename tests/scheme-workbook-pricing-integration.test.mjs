import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

test('experiment workbook route exports saved prices only from this project and scheme',
 {skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:60000},async t=>{
 const dbName=`auto_r_workbook_pricing_test_${Date.now()}`;
 const serverUrl=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
 const admin=new pg.Pool({connectionString:serverUrl,connectionTimeoutMillis:5000});await admin.query(`CREATE DATABASE ${dbName}`);
 const url=new URL(serverUrl);url.pathname=`/${dbName}`;process.env.DATABASE_URL=url.href;
 const db=await import('../apps/api/src/repositories/database.mjs');
 t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${dbName}`);}finally{await admin.end();}});
 await (await import('../apps/api/src/repositories/research-state-repository.mjs')).initializeResearchRepository();
 const {createResearchProject}=await import('../apps/api/src/services/research-service.mjs');
 const {submitChatMessage}=await import('../apps/api/src/services/research-chat-service.mjs');
 const repo=await import('../apps/api/src/repositories/recommendation-repository.mjs');
 const project=(await createResearchProject({name:'Workbook pricing fixture'})).project,other=(await createResearchProject({name:'Other pricing project'})).project;
 await repo.saveProcurementSettings(project.id,{settings:{country:'CN',currency:'CNY'},expectedRevision:0});
 const job=await submitChatMessage(project.id,{message:'Test export only',requestKey:'workbook-fixture',onlineAllowed:false});
 const result={candidates:[{id:'C1',name:'甲醇',canonicalSmiles:'CO'}],screenings:[{label:'E1',candidateId:'C1',parameters:{},reactants:[{name:'甲醇',canonicalSmiles:'CO'}]}],products:[]};
 await db.query("INSERT INTO research_schemes(id,project_id,origin_job_id,request_key,version,target_key,request,status,result,conversation_input) VALUES('SCHEME-EXPORT',$1,$2,'export',1,'export','{}','completed',$3,'{}')",[project.id,job.id,result]);
 const q={name:'甲醇',cas:'67-56-1',smiles:'CO',price:120,amount:100,unit:'mmol',currency:'CNY',purity:'99%',form:'neat',country:'CN',date:new Date().toISOString().slice(0,10),url:'https://example.org/current'};
 const saved=async(id,projectId,originId,status,days,price)=>db.query("INSERT INTO recommendation_runs(id,project_id,origin_kind,origin_id,request_key,status,input,result,created_at) VALUES($1,$2,'scheme',$3,$1,$4,'{}',$5,NOW()+($6||' days')::interval)",[id,projectId,originId,status,{online:[{identity:{smiles:'CO',cas:'67-56-1'},rows:[{...q,price}]}]},days]);
 await saved('old',project.id,'SCHEME-EXPORT','completed',-2,100);
 await saved('current',project.id,'SCHEME-EXPORT','completed',-1,120);
 await saved('failed',project.id,'SCHEME-EXPORT','failed',0,1);
 await saved('other-project',other.id,'SCHEME-EXPORT','completed',0,2);
 await saved('other-scheme',project.id,'SCHEME-OTHER','completed',0,3);
 const procurement=await repo.schemeWorkbookProcurement(project.id,'SCHEME-EXPORT');assert.equal(procurement.runId,'current');assert.equal(procurement.online[0].rows[0].price,120);
 const {handleApiRequest}=await import('../apps/api/src/routes/research-routes.mjs');let code,headers,bytes;
 await handleApiRequest({method:'GET'},{writeHead:(c,h)=>{code=c;headers=h;},end:b=>{bytes=b;}},new URL(`http://localhost/api/projects/${project.id}/research-schemes/SCHEME-EXPORT/workbook`));
 assert.equal(code,200,String(bytes));assert.match(headers['Content-Type'],/spreadsheetml/);assert.equal(bytes.subarray(0,2).toString(),'PK');
 const {documentParserSettings}=await import('../apps/api/src/services/document-parser-settings.mjs');
 const inspect=promisify(execFile)(documentParserSettings().python,['-I','-B','-c',"import sys,io,json;from openpyxl import load_workbook;w=load_workbook(io.BytesIO(sys.stdin.buffer.read()));s=w['实验方案'];print(json.dumps({'last':s.cell(2,s.max_column).value,'sheets':w.sheetnames},ensure_ascii=False))"]);
 inspect.child.stdin.end(bytes);const parsed=JSON.parse((await inspect).stdout);assert.match(parsed.last,/1.2 CNY\/mmol/);assert.match(parsed.last,/https:\/\/example.org\/current/);assert.equal(parsed.sheets.includes('试剂报价明细'),false);
 await handleApiRequest({method:'GET'},{writeHead:c=>{code=c;},end:()=>{}},new URL(`http://localhost/api/projects/${other.id}/research-schemes/SCHEME-EXPORT/workbook`));assert.notEqual(code,200);
});
