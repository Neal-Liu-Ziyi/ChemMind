import test from 'node:test';
import assert from 'node:assert/strict';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {resolveChatIntent,applySemanticChatIntent} from '../src/repositories/project-intake-policy.mjs';
import {searchClaimIssues,withoutUnsupportedSearchClaims} from '../src/services/chat-execution-policy.mjs';

const fields={question:{value:'Compare catalysts for benzoic acid + ethanol to ethyl benzoate',basis:'user-stated'},constraints:{value:'No halogenated solvents; prioritize isolated yield',basis:'user-stated'}};
const chat={intake:{mode:'guided',version:3,fields},jobs:[{id:'PREV',sequence:1,message:'先完善简报，暂时不要开始文献检索',attachmentIds:[],result:{kind:'intake',answer:'Brief organized'}}],files:[],documents:[],legacyMessages:[]};
const baseJob={id:'CHAT-SEMANTIC',projectId:'P',sessionId:'S',sequence:2,purpose:'auto',language:'zh',onlineAllowed:true,attachmentIds:[]};
const deps=(overrides={})=>({loadState:async()=>({project:{name:'Ethyl benzoate'}}),getChatState:async()=>chat,retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},searchLocal:async()=>({results:[]}),searchDense:async()=>({candidates:[]}),...overrides});
const output=(extra={})=>({answer:'需要结合反应端与后处理结果比较催化方案。',researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[],queries:[],fileIds:[],citationIds:[],nextQueries:[],...extra});
const noExecution={onlineAttempts:0,onlineCompleted:0,localAttempts:0,localCompleted:0,pagesRead:0,status:'not-requested'};

test('semantic classification uses an exact quote of the latest message and respects explicit controls',()=>{
  const message='照这个范围看看同行怎么做的';
  const policy=resolveChatIntent({message,purpose:'auto'},chat.intake);
  assert.equal(policy.locked,false);
  assert.equal(applySemanticChatIntent(policy,{intent:'research',intentQuote:message,retrievalScope:'online'},message).mode,'research');
  assert.equal(applySemanticChatIntent(policy,{intent:'research',intentQuote:'开始文献调研',retrievalScope:'online'},message).mode,'question');
  for(const message of ['先别查文献，继续完善简报','稍后再搜索论文','不用联网搜索，只分析已有数据',"Don't search for papers yet"]){
    const guarded=resolveChatIntent({message,purpose:'auto'},chat.intake);
    assert.equal(guarded.allowSearch,false,message);
    assert.notEqual(applySemanticChatIntent(guarded,{intent:'research',intentQuote:message,retrievalScope:'online'},message).mode,'research');
  }
});

for(const message of ['开始查一下相关文献，看看哪些催化方案适合我们这个项目。','帮我找些相关论文','照这个范围看看同行怎么做的','有没有人做过我们讨论的这个体系？','Could you see what has been published about this?']){
  test(`a model-recognized natural research request executes scholarly retrieval: ${message}`,async()=>{
    let searches=0,calls=0;const phases=[];
    const result=await executeChatWorkflow({...baseJob,message},deps({
      progress:async phase=>phases.push(phase),
      capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),
      scholarAdapter:{search:async request=>{searches++;assert.match(request.query,/benzoic acid ethanol/);return {candidates:[],providerCalls:[{provider:'crossref',status:'completed'}]};}},
      generate:async({context,outputSchema})=>{
        calls++;
        assert.deepEqual(Object.fromEntries(Object.entries(context.projectBrief).map(([key,{truncated,...field}])=>{assert.notEqual(truncated,true,'Research brief must remain complete');return [key,field];})),fields);
        if(calls===1){assert.match(context.intentInstructions,/Classify/);assert.equal(context.executionFacts.onlineAttempts,0);assert.ok(outputSchema.schema.properties.intent.enum.includes('intake'));return {output:output({intent:'research',intentQuote:message,retrievalScope:'online',queries:['benzoic acid ethanol solid acid isolated yield']})};}
        assert.equal(context.responseMode,'research');assert.equal(context.executionFacts.onlineCompleted,1);
        return {output:output({answer:'本轮已检索相关文献，但未返回候选条目。'})};
      },
    }));
    assert.equal(searches,1);assert.equal(calls,2);assert.equal(result.kind,'research');assert.equal(result.briefPatch.mode,'research');
    assert.ok(phases.includes('searching'));assert.equal(result.searchExecution.onlineCompleted,1);assert.equal(result.searchExecution.status,'completed');
  });
}

for(const [message,intent,retrievalScope] of [['催化剂和反应时间还没定','intake','none'],['帮我解释一下催化剂为什么影响速率','answer','none'],['这组数据波动大说明什么？','analysis','none'],['刚才到底有没有搜索？','status','none']]){
  test(`semantic ${intent} handling does not dispatch a search`,async()=>{
    const result=await executeChatWorkflow({...baseJob,message},deps({
      generate:async()=>({output:output({intent,intentQuote:message,retrievalScope,queries:['a stray planner query']})}),
      capabilityStatus:async()=>assert.fail('must not search online'),searchLocal:async()=>assert.fail('must not search locally'),
    }));
    assert.equal(result.kind,intent);assert.equal(result.searchExecution.onlineAttempts,0);
  });
}

test('explicit no-search requests override a conflicting semantic plan',async()=>{
  const message='先别查文献，只帮我完善简报';
  const result=await executeChatWorkflow({...baseJob,message},deps({
    generate:async()=>({output:output({intent:'research',intentQuote:message,retrievalScope:'online',queries:['benzoic acid ethanol']})}),
    capabilityStatus:async()=>assert.fail('must not search'),searchLocal:async()=>assert.fail('must not search'),
  }));
  assert.equal(result.kind,'intake');assert.equal(result.searchExecution.onlineAttempts,0);
});

test('declining search still allows a semantic ordinary explanation instead of forcing brief setup',async()=>{
  const message='不用搜索，解释一下为什么催化剂会影响速率';
  const result=await executeChatWorkflow({...baseJob,message},deps({
    generate:async()=>({output:output({intent:'answer',intentQuote:message,retrievalScope:'none'})}),
    capabilityStatus:async()=>assert.fail('no search requested'),
  }));
  assert.equal(result.kind,'answer');assert.equal(result.searchExecution.onlineAttempts,0);
});
test('data-only analysis ignores incidental literature query suggestions while retaining the data input',async()=>{
 for(const retrievalScope of ['project','online']){
  const message='请解释这组模拟数据中的零值和缺失值。';let calls=0;
  const result=await executeChatWorkflow({...baseJob,message,attachmentIds:['CSV']},deps({
   getChatState:async()=>({...chat,files:[{id:'CSV',kind:'data',filename:'simulated.csv'}]}),
   fileInputs:async()=>({images:[],documents:[{id:'CSV',filename:'simulated.csv',text:'sample,value\nA,0\nB,\nSynthetic test data'}]}),
   searchLocal:async()=>assert.fail('Data-only analysis must not search papers'),searchDense:async()=>assert.fail('No paper vectors'),capabilityStatus:async()=>assert.fail('No online search'),
   generate:async({context})=>{calls++;if(calls>1)assert.ok(context.attachedData.some(d=>d.id==='CSV'));return {output:output({intent:'analysis',intentQuote:message,materialScope:'other',retrievalScope,queries:['missing measurement conversion'],queryPlans:[{purpose:'targeted',gap:'measurement interpretation',concepts:['missing measurement']}],answer:'模拟数据中零值与缺失值不同，不能将缺失值当作零值。'})};},
  }));
  assert.equal(result.searchExecution.localAttempts,0);assert.equal(result.searchExecution.onlineAttempts,0);assert.match(result.answer,/缺失值/);
 }
});

test('missing required research topic produces one clarification without dispatching tools',async()=>{
  const message='帮我做个文献调研';
  const result=await executeChatWorkflow({...baseJob,message},deps({
    getChatState:async()=>({...chat,jobs:[],intake:{version:0,mode:'offered',fields:{}}}),
    generate:async()=>({output:output({intent:'research',intentQuote:message,retrievalScope:'none',missingInformation:['researchQuestion'],answer:'你希望调研什么研究问题？'})}),
    capabilityStatus:async()=>assert.fail('missing topic'),searchLocal:async()=>assert.fail('missing topic'),
  }));
  assert.equal(result.kind,'answer');assert.match(result.answer,/研究问题/);assert.equal(result.searchExecution.onlineAttempts,0);
});

test('a local-file request reads the selected project PDF without online discovery',async()=>{
  const message='看看我上传的这篇论文';let calls=0;
  const result=await executeChatWorkflow({...baseJob,message,attachmentIds:['F']},deps({
    getChatState:async()=>({...chat,files:[{id:'F',documentId:'D',kind:'literature'}],documents:[{id:'D',title:'Uploaded study',pageCount:1}]}),
    generate:async({context})=>({output:++calls===1?output({intent:'analysis',intentQuote:message,retrievalScope:'project',fileIds:['F'],queries:['benzoic acid ethanol']}):output({answer:'该页报告了实验条件 [S1]。',citationIds:['S1']})}),
    capabilityStatus:async()=>assert.fail('project-only scope must not search online'),readSpan:async()=>({sourceSpan:{documentTitle:'Uploaded study',textContent:'A reported experiment.'}}),
  }));
  assert.equal(result.searchExecution.onlineAttempts,0);assert.equal(result.searchExecution.pagesRead,1);assert.equal(result.citations.length,1);
});

test('unsupported search claims receive one repair and cannot survive a repeated false claim',async()=>{
  let calls=0;const message='继续完善简报';
  const falseAnswer='已开始将文献检索聚焦于苯甲酸乙酯的直接酯化。\n\n需要比较反应端与后处理损失。';
  const result=await executeChatWorkflow({...baseJob,message},deps({
    generate:async({context})=>{calls++;if(calls===2){assert.equal(context.executionFacts.onlineCompleted,0);assert.ok(context.unsupportedExecutionClaims.length);}return {output:output({intent:'intake',answer:falseAnswer,researchNotes:'我已经搜索文献。'})};},
    capabilityStatus:async()=>assert.fail('repair must not dispatch search'),
  }));
  assert.equal(calls,2);assert.doesNotMatch(result.answer,/已开始|已经搜索/);assert.match(result.answer,/反应端与后处理损失/);assert.equal(result.researchNotes,'');
});

for(const failure of ['not-configured','throws','all-providers-failed']){
  test(`failed online retrieval is visible and cannot be described as completed: ${failure}`,async()=>{
    let calls=0;const message='查一下相关文献';
    const result=await executeChatWorkflow({...baseJob,message},deps({
      capabilityStatus:async()=>({onlineLiterature:{providers:failure==='not-configured'?[]:[{id:'crossref',configured:true}]}}),
      scholarAdapter:{search:async()=>{if(failure==='throws')throw new Error('unavailable');return {candidates:[],providerCalls:[{provider:'crossref',status:'failed'}]};}},
      generate:async()=>({output:++calls===1?output({intent:'research',intentQuote:message,retrievalScope:'online',queries:['benzoic acid ethanol']}):output({answer:'我已经完成在线文献搜索。\n\n固体酸的效果仍待验证。'})}),
    }));
    assert.equal(result.searchExecution.onlineCompleted,0);assert.match(result.answer,/在线文献检索未成功/);assert.doesNotMatch(result.answer,/已经完成在线文献搜索/);assert.equal(calls,3);
  });
}

test('web-off research uses project lookup and states its actual scope',async()=>{
  let calls=0;const message='开始文献调研';
  const result=await executeChatWorkflow({...baseJob,message,onlineAllowed:false},deps({
    generate:async()=>({output:++calls===1?output({intent:'research',intentQuote:message,retrievalScope:'online',queries:['benzoic acid ethanol']}):output({answer:'项目中暂无可用的相关论文。'})}),
    capabilityStatus:async()=>assert.fail('web is off'),
  }));
  assert.equal(result.searchExecution.status,'disabled');assert.equal(result.searchExecution.localCompleted,1);assert.match(result.answer,/本轮未开启在线检索/);
});

test('search/read claims distinguish suggestions, limitations, local search and full-text access',()=>{
  for(const text of ['我们可以搜索相关文献。','我尚未开展文献检索。','I can search the literature next.','We found a trend in your data.'])assert.deepEqual(searchClaimIssues(text,noExecution),[],text);
  for(const text of ['已开始搜索文献。','我已经查到相关论文。','I have searched the literature.','我已阅读全文。'])assert.ok(searchClaimIssues(text,noExecution).length,text);
  assert.ok(searchClaimIssues('我已搜索在线数据库。',{...noExecution,localCompleted:1}).length);
  assert.equal(searchClaimIssues('我已搜索项目文献。',{...noExecution,localCompleted:1}).length,0);
  assert.ok(searchClaimIssues('我已阅读全文。',{...noExecution,onlineCompleted:1}).length);
  assert.doesNotMatch(withoutUnsupportedSearchClaims('尚未阅读全文，但我已搜索文献。',noExecution),/我已搜索/);
});
for(const [message,intent] of [['刚才到底有没有搜索？','status'],['不用再找论文，解释一下转化率和分离收率有什么区别。','answer'],['先别查文献，继续完善简报。','intake']]){
 test(`an imported-source restriction does not turn ${intent} into a new paper analysis`,async()=>{
  const result=await executeChatWorkflow({...baseJob,message,sourceMode:'imported',onlineAllowed:false},deps({generate:async({outputSchema})=>{assert.ok(!outputSchema.name.startsWith('imported_'),'Do not bypass intent handling merely because sources are restricted');return {output:output({intent,intentQuote:message,retrievalScope:'none',materialScope:'none'})};},retrieveChunks:async()=>assert.fail('No new paper reading'),searchLocal:async()=>assert.fail('No local search'),capabilityStatus:async()=>assert.fail('No online search')}));
  assert.equal(result.kind,intent);assert.equal(result.searchExecution.onlineAttempts,0);assert.equal(result.searchExecution.localAttempts,0);
 });
}
test('a network ban persists across a following local-search command and overrides an online plan',async()=>{
 const message='不要联网，但请检索本地文献';let calls=0,local=0;
 const policy=resolveChatIntent({...baseJob,message},chat.intake);assert.equal(policy.allowSearch,false);assert.equal(policy.allowProjectRetrieval,true);
 const result=await executeChatWorkflow({...baseJob,message},deps({generate:async()=>({output:++calls===1?output({intent:'research',intentQuote:message,retrievalScope:'online',queries:['benzoic acid ethanol']}):output({answer:'项目内未发现匹配依据。'})}),searchLocal:async()=>{local++;return {results:[]};},capabilityStatus:async()=>assert.fail('Network ban must remain effective')}));
 assert.ok(local>0);assert.equal(result.searchExecution.onlineAttempts,0);assert.equal(result.searchExecution.onlineCompleted,0);assert.ok(result.searchExecution.localCompleted>0);
});
test('an explicit research mode cannot turn a grounded status answer into another search',async()=>{
 const message='查询任务现在是什么状态？';
 const result=await executeChatWorkflow({...baseJob,message,purpose:'research',sourceMode:'imported',onlineAllowed:false},deps({generate:async()=>({output:output({intent:'status',intentQuote:message,retrievalScope:'none'})}),retrieveChunks:async()=>assert.fail('Status must not read more chunks'),searchLocal:async()=>assert.fail('Status must not search')}));
 assert.equal(result.kind,'status');assert.equal(result.searchExecution.localAttempts,0);
});
test('accurate negative execution statements do not trigger another model call, while contrasting false claims still fail',()=>{
 for(const message of ['本轮不执行文献检索。','本轮不会重新查询。','前一次任务已失败，未完成项目内论文检索或阅读。','在线检索和本地检索均未完成。','I will not search again.'])assert.deepEqual(searchClaimIssues(message,noExecution),[],message);
 assert.ok(searchClaimIssues('尚未阅读全文但我已搜索网上文献。',noExecution).some(i=>i.kind==='search'));
 assert.ok(searchClaimIssues('I have not searched but I have read the paper.',noExecution).some(i=>i.kind==='reading'));
 assert.ok(searchClaimIssues('我已阅读全文。',{...noExecution,pagesRead:1}).some(i=>i.kind==='reading'),'One read page does not prove whole-document coverage');
 assert.deepEqual(searchClaimIssues('I have read the full text.',{...noExecution,pagesRead:1,verifiedFullTextDocuments:1}),[]);
});
test('an unbound intent quote cannot enter adaptive research or publish proposed record updates',async()=>{
 let calls=0;const message='请解释这句话';const result=await executeChatWorkflow({...baseJob,message},deps({getChatState:async()=>({...chat,intake:{...chat.intake,mode:'started'}}),generate:async()=>{calls++;return {output:output({intent:'research',intentQuote:'a different request',retrievalScope:'online',queries:['benzoic acid ethanol'],researchDimensions:['catalysts'],projectMemoryUpdates:[]})};},searchLocal:async()=>assert.fail('No retrieval after failed intent binding'),capabilityStatus:async()=>assert.fail('No online action after failed intent binding')}));
 assert.equal(calls,1);assert.equal(result.kind,'answer');assert.match(result.answer,/意图判断未能对应/);assert.equal(result.searchExecution.onlineAttempts,0);
});
test('a selected research mode and conflicting adaptive plan cannot bypass a full search ban',async()=>{
 let calls=0;const message='先别查文献';
 const result=await executeChatWorkflow({...baseJob,message,purpose:'research'},deps({generate:async()=>{calls++;return {output:output({intent:'research',intentQuote:message,retrievalScope:'online',queries:['benzoic acid ethanol'],researchDimensions:['catalysts']})};},searchLocal:async()=>assert.fail('No search permitted'),capabilityStatus:async()=>assert.fail('No online search permitted')}));
 assert.equal(calls,1);assert.equal(result.kind,'answer');assert.equal(result.searchExecution.localAttempts,0);assert.equal(result.searchExecution.onlineAttempts,0);
});
