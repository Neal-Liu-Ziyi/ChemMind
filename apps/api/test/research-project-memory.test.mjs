import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMemoryUpdates, selectProjectMemories, memorySearchTerms,selectProgramExperiences } from '../src/repositories/research-memory-policy.mjs';
import {experienceLiteratureSource} from '../src/repositories/program-chat-experience-sources.mjs';
import {memoryTopicConcepts} from '../src/repositories/memory-topic-policy.mjs';
import { executeChatWorkflow } from '../src/services/research-chat-service.mjs';
const emptyReuse={summary:'',applicability:[],nonApplicability:[],counterexamples:[]};
const update=(extra={})=>({memoryId:'',expectedVersion:0,category:'constraint',evidenceType:'user-reported',status:'active',content:'Use only nickel catalysts.',reason:'Explicit constraint',sourceIds:['current-user'],sourceQuotes:['Use only nickel catalysts.'],reuse:emptyReuse,...extra});
test('memory provenance rejects fabricated quotes, cross-project references and self-confirmed observations',()=>{
  const context={sources:[{id:'current-user',kind:'user',text:'Use only nickel catalysts.'}],currentMemories:[]};
  assert.equal(validateMemoryUpdates([update()],context).accepted.length,1);
  for(const item of [update({sourceQuotes:['Use palladium']}),update({sourceIds:['OTHER-PROJECT']}),update({evidenceType:'user-confirmed'}),update({memoryId:'OTHER-MEMORY',expectedVersion:1})])assert.equal(validateMemoryUpdates([item],context).accepted.length,0);
});
test('simulated measurements remain simulated and model statements cannot be stored as literature facts',()=>{
  const context={sources:[{id:'current-user',kind:'user',text:'SIMULATED DATA: Yield 80%.'}],answer:'A catalyst may be better.'};
  const a=validateMemoryUpdates([update({category:'experiment',content:'Yield 80%.',sourceQuotes:['Yield 80%.']})],context).accepted[0];
  assert.equal(a.evidenceType,'simulated');assert.equal(a.reuse,null);
  assert.equal(validateMemoryUpdates([update({evidenceType:'literature'})],context).accepted.length,0);
  const b=validateMemoryUpdates([update({evidenceType:'user-reported',sourceIds:['current-answer'],sourceQuotes:['A catalyst may be better.']})],context);
  assert.equal(b.accepted.length,0);
});
test('simulation in a mixed message does not relabel an explicit project constraint',()=>{
  const accepted=validateMemoryUpdates([update()],{sources:[{id:'current-user',kind:'user',text:'Use only nickel catalysts. SIMULATED DATA: yield 80%.'}]}).accepted;
  assert.equal(accepted[0].evidenceType,'user-reported');
});
test('literature memory retains permanent page provenance and conditions for reuse',()=>{
  const item=update({category:'failure',evidenceType:'literature',content:'Nickel deactivated under oxygen.',sourceIds:['S9'],sourceQuotes:['Nickel deactivated under oxygen.'],reuse:{summary:'Compare oxygen-controlled runs.',applicability:['This catalyst system'],nonApplicability:['Other metals'],counterexamples:['Unknown beyond this study']}});
  const context={sources:[{id:'S9',key:'LIT-9:p3',kind:'full-text',text:'Nickel deactivated under oxygen.',pageNumber:3,url:'/api/projects/P1/literature/LIT-9/file#page=3'}]};
  const accepted=validateMemoryUpdates([item],context).accepted[0];
  assert.equal(accepted.sourceRefs[0].id,'LIT-9:p3');assert.equal(accepted.sourceRefs[0].pageNumber,3);assert.ok(accepted.reuse);
  assert.equal(validateMemoryUpdates([{...item,reuse:{...item.reuse,summary:'Contact me@example.com'}}],context).accepted[0]?.reuse,null);
});
test('cross-project experience search retains exclusion-only matches without asserting applicability',()=>{
 const e={id:'EXPERIENCE',originProjectId:'ORIGIN',available:true,summary:'Retain matched controls.',applicability:['Controlled oxygen exposure'],nonApplicability:['Palladium chemistry'],counterexamples:['A water-sensitive catalyst requires separate tests.'],createdAt:'2026-09-01'};
 const selected=selectProgramExperiences([e,{...e,id:'STALE',available:false},{...e,id:'OWN',originProjectId:'TARGET'}],'TARGET','palladium');assert.equal(selected.length,1);assert.equal(selected[0].selectionBasis.applicabilityEstablished,false);assert.deepEqual(selected[0].nonApplicability,e.nonApplicability);assert.deepEqual(selected[0].counterexamples,e.counterexamples);assert.deepEqual(selected[0].selectionBasis.matchedLimitTerms,['palladium']);assert.deepEqual(selected[0].selectionBasis.matchedContextTerms,[]);
});
test('bilingual experience topics recall exclusions without equating chemical forms or opposite conditions',()=>{
 const e={id:'E',originProjectId:'ORIGIN',available:true,summary:'Oxygen-controlled nickel screening.',applicability:['Nickel chloride in oxygen-free conditions'],nonApplicability:['Palladium catalysis or wet conditions'],counterexamples:['A water-containing catalyst gave a different result.']};
 const selected=selectProgramExperiences([e],'TARGET','镍催化剂与钯催化剂的氧气影响');assert.equal(selected.length,1);assert.ok(selected[0].selectionBasis.matchedContextConcepts.includes('nickel'));assert.ok(selected[0].selectionBasis.matchedLimitConcepts.includes('palladium'));assert.equal(selected[0].selectionBasis.applicabilityEstablished,false);assert.equal(selected[0].applicability[0],e.applicability[0]);
 assert.deepEqual(memoryTopicConcepts('nickelodeon ironman watertight'),[]);assert.deepEqual(memoryTopicConcepts('oxygen-free').map(c=>c.id),['oxygen']);assert.ok(memoryTopicConcepts('无水条件').some(c=>c.id==='water'),'Topic recall never interprets polarity');
 const reverse={...e,summary:'镍催化剂，排除含水条件',applicability:['需要氧气控制'],nonApplicability:['不适用于钯'],counterexamples:['水会改变现象']};assert.equal(selectProgramExperiences([reverse],'TARGET','palladium water').length,1);
});
test('literature experience identities bind source project, exact document, pages and extraction version',()=>{
 const ref={id:'S1',kind:'full-text',documentId:'D1',pages:[2],quote:'Known source text',url:'/api/projects/P/literature/D1/file#page=2',chunkId:'C1',setId:'SET1',ocrRunId:'OCR1'};
 assert.equal(experienceLiteratureSource('P',ref).chunkId,'C1');assert.equal(experienceLiteratureSource('P',ref).ocrRunId,'OCR1');assert.equal(experienceLiteratureSource('OTHER',ref),null);assert.equal(experienceLiteratureSource('P',{...ref,documentId:'D2'}),null);assert.equal(experienceLiteratureSource('P',{...ref,pages:[],pageNumber:0}),null);
 const item=update({category:'failure',evidenceType:'literature',content:'Known source text',sourceIds:['S1'],sourceQuotes:['Known source text'],reuse:{summary:'Keep controls.',applicability:['Known conditions'],nonApplicability:['Other settings'],counterexamples:['Unknown']}});
 const validated=validateMemoryUpdates([item],{sources:[{...ref,text:'Known source text',extractionSource:'paddleocr-approved',ocrDecisionId:'DEC1'}]}).accepted[0];assert.equal(validated.sourceRefs[0].setId,'SET1');assert.equal(validated.sourceRefs[0].ocrDecisionId,'DEC1');
});
test('old messages cannot rewrite researcher-confirmed notes or revive retracted notes',()=>{
  const old={memoryId:'PM-1',version:3,createdBy:'researcher',evidenceType:'user-confirmed',status:'active',content:'Use a palladium control.'};
  const item=update({memoryId:old.memoryId,expectedVersion:3,sourceIds:['old-user']});
  assert.equal(validateMemoryUpdates([item],{sources:[{id:'old-user',kind:'user',text:'Use only nickel catalysts.'}],currentMemories:[old]}).accepted.length,0);
  assert.equal(selectProjectMemories([{...old,status:'retracted',createdAt:'2026-01-01'}],'palladium').length,0);
});
test('important project constraints survive a bounded selection and Chinese topics have lexical terms',()=>{
  const items=Array.from({length:30},(_,i)=>({memoryId:`M${i}`,version:1,category:'experiment',status:'active',content:'Unrelated observation '.repeat(20),createdAt:'2026-01-02'}));
  items.push({memoryId:'GOAL',version:1,category:'constraint',status:'active',content:'必须使用镍催化剂',createdAt:'2026-01-01'});
  const selected=selectProjectMemories(items,'镍催化剂',1000);
  assert.equal(selected[0].memoryId,'GOAL');assert.ok(JSON.stringify(selected).length<1100);
  assert.ok(memorySearchTerms('上次镍催化剂失败原因').includes('失败'));
});
test('a new conversation receives project notes and relevant older files without merging message histories',async()=>{
  const memory={memoryId:'PM-1',version:2,category:'constraint',evidenceType:'user-confirmed',status:'active',content:'Use only nickel catalysts.'};
  const job={id:'CHAT-NEW',projectId:'P1',sessionId:'NEW',sequence:20,message:'What should we try next?',attachmentIds:[],language:'en',onlineAllowed:false};
  let received;
  const result=await executeChatWorkflow(job,{
    loadState:async()=>({project:{name:'Project one'}}),
    getChatState:async()=>({jobs:[],files:[{id:'FILE-1',filename:'observations.csv',kind:'data'}],documents:[],legacyMessages:[]}),
    retrieveSharedContext:async()=>({projectMemory:[memory],relatedHistory:[{id:'OLD',message:'Nickel failed.',answer:'Consider controls.',attachmentIds:['FILE-1']}],relatedFileIds:['FILE-1'],programExperiences:[],totalMemoryItems:1}),
    fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},
    generate:async({context})=>{received=context;return {output:{intent:'answer',answer:'Respect the nickel-only constraint.',researchNotes:'',queries:[],fileIds:[],projectMemoryUpdates:[]}};},
  });
  assert.deepEqual(received.history,[]);assert.equal(received.projectMemory[0].version,2);
  assert.equal(received.relatedProjectHistory[0].id,'OLD');assert.equal(received.files[0].relevantToQuestion,true);
  assert.equal(result.memoryContext.items,1);
});
