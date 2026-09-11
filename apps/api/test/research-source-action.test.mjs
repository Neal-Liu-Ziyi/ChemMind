import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceReadingInput,readResearchSources,sourceReadingChatSources} from '../src/services/research-source-action.mjs';
import {assertCurrentHybridSources} from '../src/services/hybrid-chunk-service.mjs';
import {executeNextResearchAction} from '../src/services/research-action-service.mjs';
const row=(id,text,page=1)=>({id,document_id:'D',title:'Catalyst study',chunk_set_id:'SET',extraction_id:'EX',kind:'paragraph',eligible:true,ordinal:Number(id.slice(1)),section_path:['Results'],retrieval_text:text,source_objects:{locators:[{pageNumber:page}]},hybridRank:1});
const rows=[row('C1','The catalyst was reused in this study.'),row('C2','However, catalyst activity decreased with water.')];
const context={project:{id:'P',status:'active',program_status:'active',mode:'research'},contextHash:'CTX',sourceOptions:[{id:'L',basis:'literature',kind:'literature-citation',documentId:'D',currentSetId:'SET',quote:rows[0].retrieval_text,pages:[1],label:'Study'}]};
const state={stageQuestion:'Compare catalyst reuse',status:'awaiting-decision',questions:[{id:'Q',text:'What limits catalyst reuse?',status:'open'}],nextAction:{kind:'read-source',status:'proposed',sourceIds:['L'],questionIds:['Q'],requiredInputs:'Current sources',decisionRule:'Read before interpreting'}};
test('source reading binds current scope, retains contrary context and never declares semantic validation',async()=>{
 const prepared=sourceReadingInput(state,context),result=await readResearchSources(prepared.input,{retrieve:async(p,r)=>{assert.equal(p,'P');assert.deepEqual(r.documentIds,['D']);return {rows,contextRows:[...rows,{...rows[0],id:'FOREIGN',document_id:'OTHER'}],retrievalTrace:{used:false}};},verify:(p,s)=>assertCurrentHybridSources(p,s,async()=>rows)});
 assert.equal(result.coverage.selectedDocuments,1);assert.equal(result.sources[0].evidenceUnits.length,2);assert.equal(result.scientificConclusion,null);assert.equal(result.formalRecordsWritten,false);assert.match(result.sources[0].evidenceUnits[1].text,/However/);
 const sources=sourceReadingChatSources([{actionId:'ACT',sources:result.sources}]);assert.equal(sources.length,2);assert.equal(sources[1].chunkId,'C2');assert.equal(sources[1].text,rows[1].retrieval_text);assert.equal(sources[1].id,undefined);
 assert.equal(sourceReadingInput(state,{...context,sourceOptions:[{...context.sourceOptions[0],currentSetId:null,setId:'OLD'}]}),null);
 assert.equal(sourceReadingInput({...state,status:'stopped'},context),null);
 await assert.rejects(readResearchSources(prepared.input,{retrieve:async()=>({rows,contextRows:rows}),verify:async()=>{throw Object.assign(new Error('Changed source'),{code:'PAPER_SOURCE_CHANGED'});}}),{code:'PAPER_SOURCE_CHANGED'});
});
test('source-reading cancellation propagates into the active retrieval task',async()=>{
 const prepared=sourceReadingInput(state,context);let aborted=false,published=false;
 await executeNextResearchAction({claim:async()=>({id:'A',project_id:'P',input_hash:prepared.inputHash}),progress:async()=>({state,context}),isActive:async()=>false,execute:async(input,{signal})=>new Promise((resolve,reject)=>{const timer=setTimeout(resolve,2000);signal.addEventListener('abort',()=>{clearTimeout(timer);aborted=true;reject(signal.reason);},{once:true});}),finish:async(j,status,result)=>{published=!!result;}});
 assert.equal(aborted,true);assert.equal(published,false);
});
