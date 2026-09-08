import test from 'node:test';
import assert from 'node:assert/strict';
import {validateIntakeUpdates,chooseChatMode,getIntakeGuidance,ensureGuidedFollowUp,requestsBriefWork} from '../src/repositories/project-intake-policy.mjs';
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
test('natural requests to resume a brief work from every prior project mode',()=>{
  const messages=['我们继续完善简报','接着填简报','先把简报弄完','帮我补充一下简报','回到研究简报继续完善','简报我们接着完善','我们继续完善简报，检索全球英文论文是后续的要求','不要搜索，我们继续完善简报','不用搜索我们继续完善简报','Let us continue refining the research brief','Please update the project brief','Resume the brief',"Don't search just continue refining the brief"];
  for(const mode of ['offered','guided','paused','started'])for(const message of messages){
    assert.equal(chooseChatMode({purpose:'auto',message},{mode}),'intake',`${mode}: ${message}`);
  }
  for(const message of ['先不完善简报，直接开始文献调研','不要继续填写简报，现在开始文献检索',"Don't update the brief; start literature research"]){
    assert.equal(chooseChatMode({purpose:'auto',message},{mode:'paused'}),'research',message);
  }
  for(const message of ['Give me a brief explanation of ligand effects','请开始文献调研','简报已完善，现在开始文献调研']){
    assert.equal(requestsBriefWork(message),false,message);
  }
  assert.equal(chooseChatMode({purpose:'research',message:'用现有简报开始文献调研'},{mode:'guided'}),'research');
  assert.equal(chooseChatMode({purpose:'auto',message:'简报已完善，现在开始文献调研'},{mode:'paused'}),'research');
});
test('the reported paused-brief message cannot search even when the planner repeats earlier research intent',async()=>{
  const phases=[];
  const result=await executeChatWorkflow({id:'CHAT-RESUME',sequence:2,projectId:'P',sessionId:'S',purpose:'auto',message:'我们继续完善简报',language:'zh',attachmentIds:[],onlineAllowed:true},{
    loadState:async()=>({project:{name:'Suzuki ligand comparison'}}),
    getChatState:async()=>({jobs:[{id:'PREVIOUS',sequence:1,message:'请开始文献调研',attachmentIds:[],result:{answer:'Earlier literature report',kind:'research'}}],files:[],documents:[],legacyMessages:[],intake:{version:4,mode:'paused',fields:{question:{value:'Compare ligand effects',basis:'user-stated'},objects:{value:'4-bromoanisole and phenylboronic acid',basis:'user-stated'}}}}),
    retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),progress:async phase=>phases.push(phase),
    generate:async({context})=>{assert.equal(context.responseMode,'guided');return {output:{intent:'research',answer:'继续整理已有研究问题。',queries:['Suzuki PPh3 SPhos'],fileIds:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};},
    searchLocal:async()=>assert.fail('must not search local literature'),searchDense:async()=>assert.fail('must not search dense literature'),capabilityStatus:async()=>assert.fail('must not inspect online providers'),scholarAdapter:{search:async()=>assert.fail('must not search scholarly providers')},acquisitionAdapter:{acquire:async()=>assert.fail('must not acquire PDF')},
  });
  assert.equal(result.kind,'intake');assert.equal(result.briefPatch.mode,'intake');assert.equal(result.briefPatch.expectedVersion,4);
  assert.equal(result.statistics.candidates,0);assert.equal(result.statistics.pages,0);
  assert.match(result.answer,/固定的反应条件/);assert.match(result.answer,/参考文献、初步结果/);
  assert.ok(!phases.includes('searching')&&!phases.includes('selecting'));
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
