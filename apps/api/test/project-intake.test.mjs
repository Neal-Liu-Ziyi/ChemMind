import test from 'node:test';
import assert from 'node:assert/strict';
import {validateIntakeUpdates,chooseChatMode,getIntakeGuidance,ensureGuidedFollowUp} from '../src/repositories/project-intake-policy.mjs';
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
  assert.equal(chooseChatMode({purpose:'auto',message:'明确约束：\n- 用中文交流，检索全球英文论文，不按作者国籍或地区筛选。'},intake),'intake');
  assert.equal(chooseChatMode({purpose:'auto',message:'请检索全球英文论文'},intake),'research');
  assert.equal(chooseChatMode({purpose:'auto',message:'研究目标：找到相关的英文论文，暂时不要开始文献调研。'},intake),'intake');
});
test('stage guidance advances through conditions and prior results before suggesting research',()=>{
  const known=value=>({value,basis:'user-stated'}),unknown={value:'',basis:'unknown'};
  assert.equal(getIntakeGuidance({}).stageId,'question');
  const fields={objective:known('Compare isolated yield'),objects:known('Aryl bromide and boronic acid')};
  const step=getIntakeGuidance(fields);
  assert.equal(step.stageId,'conditions');assert.deepEqual(step.missingFields,['conditions','background']);assert.equal(step.questions.length,2);
  fields.conditions=known('Pd catalyst; other quantities not yet fixed');
  assert.deepEqual(getIntakeGuidance(fields).missingFields,['background']);
  fields.background=known('No experiments or results yet');
  assert.equal(getIntakeGuidance(fields).stageId,'design');
  fields.hypotheses=unknown;fields.constraints=unknown;
  assert.deepEqual(getIntakeGuidance(fields).missingFields,['successCriteria']);
  fields.successCriteria=known('Isolated yield');
  assert.equal(getIntakeGuidance(fields).ready,true);
});
test('summary-only guided replies are followed by concrete questions instead of an early research offer',()=>{
  const fields={question:{value:'Compare ligands',basis:'user-stated'},objects:{value:'Aryl bromide coupling',basis:'user-stated'}};
  const response=ensureGuidedFollowUp('研究问题已明确。\n\n你可以选择 Start literature research 后开始检索。',fields,'zh');
  assert.match(response,/已有条件与研究基础/);assert.match(response,/固定的反应条件/);assert.match(response,/相关实验/);assert.doesNotMatch(response,/Start literature/);
  const asking='你是否已有参考文献？';assert.equal(ensureGuidedFollowUp(asking,fields),asking);
});
test('explicitly deferred stages advance without repeated condition questions',()=>{
  const fields={question:{value:'Compare ligands',basis:'user-stated'},objects:{value:'Aryl bromide coupling',basis:'user-stated'},conditions:{value:'',basis:'unknown'},background:{value:'No results yet',basis:'user-stated'}};
  const response=ensureGuidedFollowUp('已记录暂时未知的条件。',fields);
  assert.match(response,/假设、限制与评价标准/);assert.doesNotMatch(response,/固定的反应条件/);assert.doesNotMatch(response,/是否做过相关实验/);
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
