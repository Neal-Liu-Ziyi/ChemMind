import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {currentRecordSources} from '../src/repositories/current-record-sources.mjs';
import {researchProposalSources} from '../src/repositories/research-proposal-repository.mjs';
import {managedEvidenceDocument} from '../src/repositories/managed-evidence-source.mjs';
import {getWorkspaceRecordGraph} from '../src/repositories/workspace-record-graph-repository.mjs';
import {readExperimentRawFile} from '../src/services/experiment-raw-files.mjs';
import {handleApiRequest} from '../src/routes/research-routes.mjs';
test('pre-cancelled source and graph checks do not begin database or file work',async()=>{
 const reason=new Error('Fixture cancellation'),controller=new AbortController();controller.abort(reason);const signal=controller.signal,client={query:()=>assert.fail('No database work after cancellation')};
 for(const work of [()=>currentRecordSources(client,'P',[],{signal}),()=>researchProposalSources(client,'P','J',{hypotheses:[]},{signal}),()=>managedEvidenceDocument(client,'P','D',new Map(),{signal}),()=>readExperimentRawFile('P','F',{signal}),()=>getWorkspaceRecordGraph('P',{signal})])await assert.rejects(work,error=>error===reason);
});
test('cancellation after the record query prevents the following source queries',async()=>{
 const reason=new Error('Stop after first read'),controller=new AbortController();let calls=0;
 const client={query:async()=>{calls++;controller.abort(reason);return {rows:[{id:'E',title:'Fixture'}]};}};
 await assert.rejects(currentRecordSources(client,'P',['E'],{signal:controller.signal}),error=>error===reason);assert.equal(calls,1);
});
test('cancellation during a pending raw-file check is not cached as a missing source and stops later files',async()=>{
 const controller=new AbortController(),reason=new Error('Stop during file verification');let started,release;
 const reached=new Promise(resolve=>{started=resolve;}),pending=new Promise(resolve=>{release=resolve;});
 class Cache extends Map{get(key){if(key==='raw:P:F1')started();return super.get(key);}}
 const cache=new Cache([['raw:P:F1',pending]]);let calls=0;
 const client={query:async()=>({rows:++calls===1?[{id:'E',title:'Measurement fixture',provenance:{recordContract:'measurement-result-v1',files:[{fileId:'F1',sha256:'hash'},{fileId:'F2',sha256:'hash'}]}}]:[]})};
 const work=currentRecordSources(client,'P',['E'],{cache,signal:controller.signal});await reached;controller.abort(reason);release({sha256:'hash'});
 await assert.rejects(work,error=>error===reason);assert.equal(cache.has('raw:P:F2'),false);assert.equal(cache.has('evidence:P:E'),false);assert.equal(calls,2);
});
test('disconnected graph requests stop before capture and release their event listeners',async()=>{
 const req=Object.assign(new EventEmitter(),{method:'GET',aborted:true}),res=Object.assign(new EventEmitter(),{destroyed:true,writeHead:()=>assert.fail('Do not reply to a disconnected client'),end:()=>assert.fail('Do not reply to a disconnected client')});
 assert.equal(await handleApiRequest(req,res,new URL('/api/projects/P/record-graph','http://localhost')),true);assert.equal(req.listenerCount('aborted'),0);assert.equal(res.listenerCount('close'),0);
});
