import test from 'node:test';
import assert from 'node:assert/strict';
import {retrieveStructureChunks} from '../src/services/structure-chunk-service.mjs';
import {retrieveWorkspaceAgenticChunks} from '../src/services/workspace-agentic-retrieval.mjs';
import {chunkSource,sourceForModel} from '../src/services/literature-analysis-policy.mjs';
import {withChunkRetrievalTrace} from '../src/services/chunk-retrieval-service.mjs';
const make=(id,text,doc='D')=>({id,document_id:doc,chunk_set_id:'SET',extraction_id:'E',eligible:true,kind:'paragraph',ordinal:1,section_path:['Results'],retrieval_text:text,source_objects:{locators:[{pageNumber:1}]}});
const rows=[make('C1','SMILES: CCO'),{...make('C2','A proposed mechanism is shown in Scheme 1.'),segments:[{startUtf16:0,endUtf16:42,member:{blockId:'B',startUtf16:0,endUtf16:42}}]}];
const source={structureOrigin:'literal-literature-smiles',documentId:'D',setId:'SET',chunkId:'C1',text:'SMILES: CCO',score:1};
const lead={id:'L',bindingHash:'H',documentId:'D',setId:'SET',score:.8,sourceContext:{kind:'mechanism',references:[{blockId:'B',mention:'Scheme 1',mentionStartUtf16:33,mentionEndUtf16:41}]}};
test('structure matches lead only to scoped original chunks with literal versus image origins retained',async()=>{
 let verified=0;const result=await retrieveStructureChunks('P',{queryText:'SMILES: CCO',rows},{search:async(p,q,options)=>{assert.deepEqual(await options.candidates(),[]);return {sources:[source,{...source,documentId:'OTHER'}],imageLeads:[lead,{...lead,documentId:'OTHER'}],trace:{status:'completed'}};},verify:async(p,r)=>{verified++;assert.equal(r.length,2);}});
 assert.equal(verified,1);assert.deepEqual(result.rows.map(r=>r.id),['C1','C2']);assert.equal(result.rows[1].structureBindings[0].origin,'unverified-image-context');assert.equal(result.rows[1].retrieval_text,rows[1].retrieval_text);
 const stale=await retrieveStructureChunks('P',{queryText:'SMARTS: [#6]',rows},{search:async()=>({sources:[{...source,setId:'OLD'}],imageLeads:[{...lead,setId:'OLD'}]}),verify:async()=>{}});assert.equal(stale.rows.length,0);
 const noQuery=await retrieveStructureChunks('P',{queryText:'general topic',rows},{search:()=>assert.fail()});assert.equal(noQuery.reason,'no-explicit-structure');
 assert.equal((await retrieveStructureChunks('P',{queryText:'SMILES: CCO',rows:[]},{search:()=>assert.fail()})).reason,'empty-scope');
});
test('Agentic structure branch joins fusion, preserves provenance limits and rejects changed binding on resume',async()=>{
 let saved,calls=0;const structure=async(p,r)=>{calls++;return {rows:r.rows.map((row,i)=>({...row,structureRank:i+1,structureScore:1,structureBindings:[{origin:'unverified-image-context',lead:{id:'L',bindingHash:'H'}}]}))};};
 const deps={currentRows:async()=>rows,keyword:async()=>({rows:[]}),dense:async()=>({rows:[]}),structure,verifyStructureBindings:async()=>{}};
 const result=await retrieveWorkspaceAgenticChunks('P',{queryText:'Analyse SMILES: CCO',documentIds:['D'],maxResults:2,onAgenticCheckpoint:async s=>{saved=s;}},deps);
 assert.equal(calls,1);assert.ok(result.retrievalTrace.agentic.plan.channels.includes('structure'));assert.equal(result.retrievalTrace.fusion.channels.structure.returned,2);assert.equal(result.rows[0].retrievalRanks.structure.rank,1);
 const model=sourceForModel(chunkSource(result.rows[0],'P','S1'));assert.deepEqual(model.retrievalBasis.origins,['unverified-image-context']);assert.equal(model.text,rows[0].retrieval_text);
 const decorated=withChunkRetrievalTrace({searchExecution:{providers:[],localCompleted:1}},[result.retrievalTrace]);assert.ok(decorated.searchExecution.providers.includes('paper-structure-context'));assert.ok(decorated.searchExecution.providers.every(p=>typeof p==='string'));
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'Analyse SMILES: CCO',documentIds:['D'],maxResults:2,agenticState:saved},{...deps,verifyStructureBindings:async()=>{throw Object.assign(new Error('Changed'),{code:'PAPER_SOURCE_CHANGED'});}}),{code:'PAPER_SOURCE_CHANGED'});assert.equal(calls,1);
});
test('paper and image pools are scoped before top-k ranking so excluded chunks cannot crowd out new sources',async()=>{
 const paper={documentId:'D',source:{chunkId:'C1',setId:'SET'}},other={documentId:'OTHER',source:{chunkId:'FOREIGN',setId:'SET'}};
 await retrieveStructureChunks('P',{queryText:'SMILES: CCO',rows:[rows[1]]},{paperCandidates:async request=>{assert.deepEqual(request.documentIds,['D']);return {candidates:[paper,other]};},imageLeads:async()=>[lead,{...lead,id:'OTHER',documentId:'OTHER'}],search:async(p,q,options)=>{assert.deepEqual((await options.paperCandidates()).candidates,[]);assert.deepEqual((await options.imageLeads()).map(l=>l.id),['L']);return {sources:[],imageLeads:[]};},verify:async()=>{}});
});
test('ambiguous structure requests retain other channels and disclose the query problem',async()=>{
 const result=await retrieveWorkspaceAgenticChunks('P',{queryText:'Compare SMILES: CCO and SMILES: CCN',documentIds:['D']},{currentRows:async()=>rows,keyword:async()=>({rows:[]}),dense:async()=>({rows:[]}),structure:()=>assert.fail('Ambiguous structure must not run')});
 assert.equal(result.retrievalTrace.agentic.unavailableChannels.find(c=>c.channel==='structure').reason,'STRUCTURE_QUERY_AMBIGUOUS');assert.ok(result.retrievalTrace.agentic.plan.channels.includes('lexical'));
});
