import test from 'node:test';
import assert from 'node:assert/strict';
import {validateIntakeUpdates,chooseChatMode} from '../src/repositories/project-intake-policy.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';

const source={id:'current-user',kind:'user',text:'Compare PPh3 and SPhos. Temperature is not known.'};
const change={field:'question',value:'Compare PPh3 and SPhos.',basis:'user-stated',sourceIds:['current-user'],sourceQuotes:['Compare PPh3 and SPhos.']};
test('guided fields accept supplied facts and explicit unknowns, not invented conditions',()=>{
  assert.equal(validateIntakeUpdates([change],[source]).length,1);
  assert.equal(validateIntakeUpdates([{...change,field:'conditions',value:'80 C',basis:'suggested',sourceIds:[],sourceQuotes:[]}],[source]).length,0);
  assert.equal(validateIntakeUpdates([{...change,sourceQuotes:['Invented fact']}],[source]).length,0);
  assert.equal(validateIntakeUpdates([{...change,field:'conditions',value:'',basis:'unknown',sourceQuotes:['Temperature is not known.']}],[source])[0].basis,'unknown');
  assert.equal(validateIntakeUpdates([{...change,field:'hypotheses',basis:'suggested',sourceIds:[],sourceQuotes:[]}],[source]).length,1);
});
test('explicit free chat and research bypass guidance while a new project defaults to intake',()=>{
  const intake={mode:'offered'};
  assert.equal(chooseChatMode({purpose:'auto',message:'Compare ligands'},intake),'intake');
  assert.equal(chooseChatMode({purpose:'question',message:'What is a ligand?'},intake),'question');
  assert.equal(chooseChatMode({purpose:'auto',message:'请开始文献调研'},intake),'research');
  assert.equal(chooseChatMode({purpose:'auto',message:'暂时不要开始文献调研'},intake),'intake');
  assert.equal(chooseChatMode({purpose:'auto',message:'帮我完善研究简报'},{mode:'paused'}),'intake');
});
test('guided turn updates the brief with no external search even if the model proposes queries',async()=>{
  const result=await executeChatWorkflow({id:'CHAT-I',sequence:1,projectId:'P',sessionId:'S',message:source.text,language:'en',attachmentIds:[],onlineAllowed:true}, {
    loadState:async()=>({project:{name:'Ligands'}}),
    getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{version:4,mode:'guided',fields:{}}}),
    retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),
    fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},
    generate:async({context})=>{assert.equal(context.responseMode,'guided');return {output:{intent:'research',answer:'Which substrates are involved?',researchNotes:'',queries:['Suzuki ligands'],fileIds:[],projectMemoryUpdates:[],briefUpdates:[change],nextBriefQuestions:['Which substrates are involved?']}};},
    searchLocal:async()=>assert.fail('No unsolicited search'),capabilityStatus:async()=>assert.fail('No external search'),
  });
  assert.equal(result.kind,'intake');assert.equal(result.briefPatch.expectedVersion,4);assert.equal(result.briefPatch.updates.length,1);assert.equal(result.statistics.pages,0);
});
test('explicit research starts a retrieval round from the outline instead of returning another interview',async()=>{
  let calls=0,searches=0;
  const result=await executeChatWorkflow({id:'CHAT-R',sequence:2,projectId:'P',sessionId:'S',purpose:'research',message:'Start literature research',language:'en',attachmentIds:[],onlineAllowed:false},{
    loadState:async()=>({project:{name:'Ligands'}}),
    getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{version:2,mode:'guided',fields:{objective:{value:'Compare ligand effects',basis:'user-stated'}}}}),
    retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},
    generate:async({context})=>{calls++;assert.equal(context.responseMode,'research');return {output:calls===1?{intent:'answer',answer:'',queries:['Suzuki ligand effects'],fileIds:[],researchNotes:'',briefUpdates:[],nextBriefQuestions:[],projectMemoryUpdates:[]}:{answer:'No project source is available; upload or enable web search.',citationIds:[],nextQueries:[],researchNotes:'',briefUpdates:[],nextBriefQuestions:[],projectMemoryUpdates:[]}};},
    searchLocal:async()=>{searches++;return {results:[]};},searchDense:async()=>({candidates:[]}),
  });
  assert.equal(result.kind,'research');assert.equal(result.briefPatch.mode,'research');assert.equal(searches,1);assert.equal(calls,2);
});
