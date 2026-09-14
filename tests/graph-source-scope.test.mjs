import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
test('graph retries preserve project and time scope while permitting repeated same-source projection',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_graph_scope_${Date.now()}`,url=new URL(process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres'),admin=new pg.Pool({connectionString:url.href});
 await admin.query(`CREATE DATABASE ${name}`);url.pathname='/'+name;process.env.DATABASE_URL=url.href;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();await admin.query(`DROP DATABASE ${name}`);await admin.end();});
 const state=await import('../apps/api/src/repositories/research-state-repository.mjs');await state.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),first=(await research.createResearchProject({name:'Graph scope fixture'})).project,second=(await research.createResearchProject({name:'Second graph scope',programId:first.programId})).project;
 const {createAgentGraphNode:createNode,createAgentGraphEdge:createEdge}=await import('../apps/api/src/repositories/agent-graph-repository.mjs');
 const scope={runId:null,projectId:first.id,programId:first.programId,informationCutoff:'2026-09-01T00:00:00Z'},input={entityType:'evidence',entityKey:'synthetic-evidence',label:'Synthetic source',properties:{fixture:true},sourceRefs:['fixture:source'],trustLevel:'untrusted',researcherConfirmed:true,idempotencyKey:'graph-scope-node'};
 const original=await createNode({...scope,input});assert.equal((await createNode({...scope,input})).node.id,original.node.id);
 await assert.rejects(createNode({...scope,projectId:second.id,input}),/project\/time scope/);
 await assert.rejects(createNode({...scope,informationCutoff:'2026-09-02T00:00:00Z',input}),/project\/time scope/);
 // Program-level endpoints allow a legitimate edge in either project, but a
 // retry key must still not retrieve the other project's existing edge.
 const sharedA=await createNode({...scope,projectId:null,input:{...input,entityKey:'shared-a',idempotencyKey:'shared-node-a'}}),sharedB=await createNode({...scope,projectId:null,input:{...input,entityKey:'shared-b',idempotencyKey:'shared-node-b'}});
 const edgeInput={sourceNodeId:sharedA.node.id,targetNodeId:sharedB.node.id,relationshipType:'derived-from',properties:{fixture:true},sourceRefs:['fixture:edge'],researcherConfirmed:true,idempotencyKey:'graph-scope-edge'};
 const edge=await createEdge({...scope,input:edgeInput});assert.equal((await createEdge({...scope,input:edgeInput})).edge.id,edge.edge.id);
 await assert.rejects(createEdge({...scope,projectId:second.id,input:edgeInput}),/project\/time scope/);
 await assert.rejects(createEdge({...scope,informationCutoff:null,input:edgeInput}),/project\/time scope/);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM agent_graph_nodes')).rows[0].n,3);assert.equal((await db.query('SELECT count(*)::int AS n FROM agent_graph_edges')).rows[0].n,1);
});
