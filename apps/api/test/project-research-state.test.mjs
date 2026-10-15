import test from 'node:test';
import assert from 'node:assert/strict';
import {executeChatWorkflow,compactResearchSources,compactResearchReviewState} from '../src/services/research-chat-service.mjs';
import {tokenSize} from '../src/services/literature-analysis-policy.mjs';
import {mergeResearchHistory,createProjectResearchState,sectionWindows,paperKey,researchScope} from '../src/services/project-research-state.mjs';
import {mapChatJob} from '../src/repositories/research-chat-repository.mjs';

const fields={question:{value:'Compare esterification catalysts',basis:'user-stated'},constraints:{value:'No halogenated solvents',basis:'user-stated'}};
const job={id:'ADAPTIVE',projectId:'P',sessionId:'S',sequence:2,message:'Investigate this project',purpose:'research',language:'en',onlineAllowed:true,attachmentIds:[]};
const candidate={candidateHash:'p1',doi:'10.1234/ester',title:'Esterification comparison',language:'en',abstractText:'A direct comparison reporting isolated yield.',access:{status:'open',pdfUrl:'https://fixture.example/p.pdf'}};
const doc={id:'D',doi:candidate.doi,title:candidate.title,status:'ready',pageCount:3};
const pages=[{pageNumber:1,textContent:'Abstract\nAn esterification comparison.\nIntroduction\nThe aim is catalyst comparison.'},{pageNumber:2,textContent:'Conclusions\nThe catalyst influenced measured results.'},{pageNumber:3,textContent:'Experimental methods\nMeasure isolated yield with calibrated controls.\nResults and discussion\nA replicated comparison.'}];
const plan=action=>({intent:'research',intentQuote:job.message,retrievalScope:'online',researchAction:action,researchDimensions:['direct system','measurement'],queries:['esterification catalyst comparison'],fileIds:[],answer:'',researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[],missingInformation:[]});
const makeDeps=(extra={})=>({loadState:async()=>({project:{name:'Fixture'}}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{mode:'guided',version:1,fields}}),researchHistory:async()=>({papers:[],queries:[],scopes:{}}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),scholarAdapter:{search:async()=>({candidates:[candidate],providerCalls:[{status:'completed',provider:'crossref'}]})},acquisitionAdapter:{acquire:async()=>({bytes:Buffer.from('PDF'),receipt:{}})},ingest:async()=>doc,documentText:async()=>pages,...extra});
const review=(sources,needsMethods=false)=>({coverage:['direct system','measurement'].map(dimension=>({dimension,status:needsMethods&&dimension==='measurement'?'missing':'supported',note:'Bound to the supplied passage.',sourceIds:sources.filter(s=>s.kind==='full-text'&&(dimension==='direct system'||s.section==='methods')).slice(0,1).map(s=>s.id)})),nextQueries:[],followPaperIds:[],readRequests:needsMethods?[{documentId:'D',sections:['methods','results'],reason:'Verify reported measurements'}]:[],decision:needsMethods?'continue':'sufficient',reason:needsMethods?'Methods still required.':'Dimensions checked.'});
const finalAnswer=sources=>({answer:`Evidence from the retained passage [${sources.find(s=>s.kind==='full-text')?.id}].`,citationIds:sources.filter(s=>s.kind==='full-text').slice(0,1).map(s=>s.id),nextQueries:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]});

test('coverage context keeps source text and IDs while dropping locator payloads',()=>{
 const source={id:'S1',key:'D:p1',documentId:'D',title:'Study',kind:'full-text',section:'methods',pages:[1],text:'A verified passage. '.repeat(400),members:Array.from({length:80},(_,i)=>({exactText:`long locator payload ${i} `.repeat(80),locators:[{pageNumber:1,bbox:[0,0,1,1]}]})),evidenceUnits:[{text:'duplicate full source '.repeat(500)}]};
 const compact=compactResearchSources([source],{maxSources:4,maxTextChars:1800,maxTotalChars:32000});
 assert.equal(compact.length,1);assert.equal(compact[0].id,'S1');assert.equal(compact[0].section,'methods');assert.ok(compact[0].text.length<=1800);assert.equal('members' in compact[0],false);assert.equal('evidenceUnits' in compact[0],false);assert.ok(tokenSize(compact)<1000);
});

test('coverage research state is bounded to useful papers and recent notes',()=>{
 const state={scope:'S',mode:'extend',newCandidates:240,seenCandidates:245,screenedNew:100,screenedReused:20,queries:Array.from({length:80},(_,i)=>({query:`query ${i}`,scope:'S',status:'completed'})),coverage:Array.from({length:12},(_,i)=>({dimension:`d${i}`,status:'missing',note:'n'.repeat(1000),sourceRefs:Array.from({length:20},()=>({key:'k',title:'t',documentId:'D',pageNumber:1,kind:'full-text'}))})),notes:Array.from({length:20},(_,i)=>({round:i,reason:'r'.repeat(2000)})),papers:Array.from({length:245},(_,i)=>({key:`p${i}`,title:`Paper ${i}`,doi:`10.1/${i}`,status:'acquired',readSections:i%2?['abstract']:[],screening:i%3?{selected:true,relevance:'direct',dimensions:['d'],reason:'relevant '.repeat(30)}:null}))};
 const compact=compactResearchReviewState(state);
 assert.equal(compact.queries.length,12);assert.equal(compact.notes.length,3);assert.equal(compact.coverage.length,8);assert.ok(compact.papers.length<=48);assert.ok(tokenSize(compact)<12000);
});

test('imported-paper action reads project-library documents without chat attachments or external retrieval',async()=>{
  let reads=0;
  const result=await executeChatWorkflow({...job,sourceMode:'imported',onlineAllowed:true},makeDeps({
    getChatState:async()=>({jobs:[],files:[],documents:[doc],legacyMessages:[],intake:{mode:'guided',version:1,fields}}),
    scholarAdapter:{search:async()=>assert.fail('Imported analysis must not search'),resolveFullText:async()=>assert.fail('Imported analysis must not resolve downloads'),citationTrail:async()=>assert.fail('Imported analysis must not expand citations')},
    acquisitionAdapter:{acquire:async()=>assert.fail('Imported analysis must not download')},
    documentText:async()=>assert.fail('Imported analysis uses chunks, not bulk page loading'),
    retrieveChunks:async()=>{reads++;return [{id:'C1',document_id:'D',extraction_id:'E1',title:doc.title,ordinal:0,rank:1,retrieval_text:pages[2].textContent,members:[{exactText:pages[2].textContent,locators:[{pageNumber:3}]}],source_objects:{locators:[{pageNumber:3}]},issues:[]}];},
    generate:async({outputSchema,context})=>{
      if(outputSchema.name.includes('plan'))return {output:{dimensions:['measurement'],queries:['isolated yield']}};
      if(outputSchema.name.includes('evidence_batch'))return {output:{facts:[{sourceId:'S1',dimension:'measurement',claim:'Measurement controls described',quote:'Measure isolated yield with calibrated controls.',stance:'context',conditions:''}],paperReviews:[{documentId:'D',sourceId:'S1',quote:'Measure isolated yield with calibrated controls.',relevance:'methodological',reason:'Measurement controls.',nextSections:[]}],limitations:[]}};
      if(outputSchema.name.includes('coverage'))return {output:{gaps:[],queries:['new query'],sufficient:true}};
      return {output:{answer:'Measurement controls described [S1].',citationIds:['S1'],researchNotes:''}};
    },
  }));
  assert.equal(reads,1);assert.equal(result.statistics.acquired,0);assert.ok(result.statistics.pages>0);assert.equal(result.searchExecution.onlineAttempts,0);assert.equal(result.citations[0].documentId,'D');
});

test('new metadata alone does not keep searching after two rounds without full-text evidence',async()=>{
  let searches=0;
  const result=await executeChatWorkflow(job,makeDeps({
    scholarAdapter:{search:async()=>({candidates:[{...candidate,candidateHash:`p${++searches}`,doi:`10.1234/new${searches}`,title:`New candidate ${searches}`}],providerCalls:[{status:'completed',provider:'crossref'}]})},
    acquisitionAdapter:{acquire:async()=>{throw new Error('no public PDF');}},
    generate:async({outputSchema,context})=>{
      if(outputSchema.name.includes('plan'))return {output:plan('extend')};
      if(outputSchema.name.includes('screening'))return {output:{candidateIds:context.candidates.map(c=>c.candidateId),decisions:context.candidates.map(c=>({candidateId:c.candidateId,relevance:'direct',reason:'Potential evidence',dimensions:['direct system']}))}};
      if(outputSchema.name.includes('coverage'))return {output:{coverage:[],nextQueries:[`different catalyst query ${searches}`],followPaperIds:[],readRequests:[],decision:'continue',reason:'Only new metadata, no full-text evidence.'}};
      return {output:{answer:'Full-text evidence remains unavailable; the candidate records are retained.',citationIds:[],nextQueries:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};
    },
  }));
  assert.equal(searches,2);assert.equal(result.stopReason,'no-new-evidence');assert.equal(result.partial,true);assert.equal(result.statistics.pages,0);
});

test('research pauses before spending the allowance reserved for a closing report',async()=>{
  const schemas=[];
  await assert.rejects(executeChatWorkflow(job,makeDeps({generate:async({outputSchema,context})=>{
    schemas.push(outputSchema.name);
    if(outputSchema.name.includes('plan'))return {output:plan('extend'),usage:{input_tokens:19000,output_tokens:1000}};
    if(outputSchema.name.includes('screening'))return {output:{candidateIds:['p1'],decisions:[{candidateId:'p1',relevance:'direct',reason:'Same system',dimensions:['direct system']}]},usage:{input_tokens:48000,output_tokens:2000}};
    assert.fail('Reserve should stop the next model call');
  }})),error=>error.code==='CHAT_BUDGET_REQUIRED'&&error.budgetRequest.reason==='CHAT_REPORT_RESERVE_REQUIRED'&&error.budgetRequest.usedTokens===70000);
  assert.equal(schemas.length,2);
});

test('research reads overview then methods, reviews coverage and writes only one final report',async()=>{
  const calls=[];let reviewCount=0,reads=0;const checkpoints=[];
  const result=await executeChatWorkflow(job,makeDeps({documentText:async()=>{reads++;return pages;},checkpoint:async r=>checkpoints.push(r),generate:async({outputSchema,context})=>{
    calls.push(outputSchema.name);
    if(outputSchema.name.includes('plan'))return {output:plan('extend')};
    if(outputSchema.name.includes('screening')){assert.deepEqual(context.projectBrief,fields);assert.match(context.candidates[0].abstract,/isolated yield/);return {output:{candidateIds:['p1'],decisions:[{candidateId:'p1',relevance:'direct',reason:'Same reaction and outcome.',dimensions:['direct system']}]}};}
    if(outputSchema.name.includes('coverage'))return {output:review(context.sources,++reviewCount===1)};
    assert.equal(reviewCount,2);assert.ok(context.sources.some(s=>s.section==='methods'));return {output:finalAnswer(context.sources)};
  }}));
  assert.equal(calls.filter(name=>name.includes('answer')).length,1);assert.equal(reads,1);assert.equal(checkpoints.length,1);
  assert.equal(result.stopReason,'coverage-sufficient');assert.equal(result.coverage.length,2);assert.equal(result.researchState.papers[0].screening.reason,'Same reaction and outcome.');
  assert.ok(result.researchState.papers[0].readSections.includes('methods'));
});

test('another conversation shares screening, reads and query history rather than repeating them',async()=>{
  const scope=researchScope(fields);
  const source={key:'D:p3:0-80',documentId:'D',doi:candidate.doi,title:doc.title,kind:'full-text',section:'methods',pageNumber:3,text:'A calibrated comparison.',url:'/api/projects/P/literature/D/file#page=3'};
  const history=mergeResearchHistory([{id:'OLD',updated_at:new Date(),result:{researchState:{scope,papers:[{...candidate,key:paperKey(candidate),documentId:'D',scope,screening:{selected:true,relevance:'direct',reason:'Relevant',dimensions:[]},readSections:['abstract','introduction','conclusion','methods','results'],readSources:[source]}],queries:[{query:'esterification catalyst comparison',scope,status:'completed'}],coverage:[],notes:[]}}}]);
  let reports=0;
  const result=await executeChatWorkflow({...job,sessionId:'SECOND'},makeDeps({researchHistory:async()=>history,getChatState:async()=>({jobs:[],files:[],documents:[doc],legacyMessages:[],intake:{mode:'guided',version:1,fields}}),scholarAdapter:{search:async()=>assert.fail('completed query must not repeat')},documentText:async()=>assert.fail('already-read passages should be reused'),generate:async({outputSchema,context})=>{
    if(outputSchema.name.includes('plan')){assert.equal(context.projectResearchState.papers.length,1);return {output:plan('extend')};}
    if(outputSchema.name.includes('screening'))assert.fail('screening is already recorded');
    if(outputSchema.name.includes('coverage'))return {output:review(context.sources)};
    reports++;return {output:finalAnswer(context.sources)};
  }}));
  assert.equal(result.statistics.newCandidates,0);assert.equal(result.statistics.knownCandidates,1);assert.equal(reports,1);assert.equal(result.researchState.screenedReused,1);
});

test('project research state supports changed scope, refresh, retry and status without phrase-specific rules',()=>{
  const scope=researchScope(fields),paper={...candidate,scope,screening:{selected:false},readSections:['methods'],readSources:[],retryAfter:'2099-01-01T00:00:00Z'};
  const history={papers:[paper],queries:[{scope,query:'Catalyst COMPARISON',status:'completed'}],scopes:{}};
  const normal=createProjectResearchState(history,fields);assert.equal(normal.canReuseScreening(paper),true);assert.equal(normal.retryDue(paper),false);assert.ok(normal.queried.has('catalyst comparison'));
  assert.equal(createProjectResearchState(history,fields,'retry-access').retryDue(paper),true);
  assert.equal(createProjectResearchState(history,fields,'refresh').queried.size,0);
  assert.equal(createProjectResearchState(history,{question:{value:'Another reaction'}}).canReuseScreening(paper),false);
  assert.equal(createProjectResearchState(history,fields,'change-focus').canReuseScreening(paper),false);
});

test('section reading preserves page offsets and never labels a missing heading as a known section',()=>{
  const body='A long prefix. '.repeat(400)+'\nExperimental methods\nImportant conditions near the end.\nConclusions\nOutcome.';
  const windows=sectionWindows([{pageNumber:7,textContent:body}],['methods'],['conditions']);
  assert.equal(windows[0].pageNumber,7);assert.ok(windows[0].start>3000);assert.match(windows[0].text,/Important conditions/);assert.equal(body.slice(windows[0].start,windows[0].end),windows[0].text);
  assert.ok(sectionWindows([{pageNumber:1,textContent:'No recognizable section structure here.'}],['methods']).every(w=>w.section==='excerpt'));
});

test('private full text in research state is omitted from public chat polling',()=>{
  const row={id:'POLL',sequence:1,state:'running',progress:{researchState:{scope:'S',papers:[{readSources:[{text:'private complete source'}]}],coverage:[]}},created_at:new Date(),updated_at:new Date()};
  const result=mapChatJob(row);assert.equal(result.progress.researchState,undefined);assert.equal(result.progress.researchSummary.scope,'S');assert.equal(JSON.stringify(result).includes('private complete source'),false);
});

test('failed primary downloads use ranked reserves in the same batch',async()=>{
  const blocked={...candidate,candidateHash:'blocked',doi:'10.1234/blocked',title:'Blocked relevant study'};const attempted=[];
  const result=await executeChatWorkflow(job,makeDeps({scholarAdapter:{search:async()=>({candidates:[blocked,candidate]})},acquisitionAdapter:{acquire:async paper=>{attempted.push(paper.candidateHash);if(paper.candidateHash==='blocked')throw Object.assign(new Error('Denied'),{code:'OPEN_ACCESS_PROVIDER_REJECTED',details:{status:403}});return {bytes:Buffer.from('PDF'),receipt:{}};}},generate:async({outputSchema,context})=>{
    if(outputSchema.name.includes('plan'))return {output:plan('extend')};
    if(outputSchema.name.includes('screening'))return {output:{candidateIds:['blocked','p1'],decisions:[]}};
    if(outputSchema.name.includes('coverage'))return {output:{...review(context.sources),coverage:[{dimension:'direct system',status:'supported',note:'A study',sourceIds:[context.sources.find(s=>s.kind==='full-text').id]},{dimension:'measurement',status:'missing',note:'Methods not checked',sourceIds:[]}]}};
    return {output:finalAnswer(context.sources)};
  }}));
  assert.deepEqual(attempted,['blocked','p1']);assert.equal(result.statistics.acquired,1);assert.equal(result.stopReason,'evidence-gaps-remain');
});

test('a summary action uses existing evidence without screening, discovery or a coverage loop',async()=>{
  const scope=researchScope(fields),history={papers:[{...candidate,documentId:'D',scope,screening:{selected:true},readSources:[{key:'D:p1',documentId:'D',pageNumber:1,kind:'full-text',title:doc.title,text:'Existing evidence',url:'/api/projects/P/literature/D/file#page=1'}]}],queries:[],scopes:{}};
  const calls=[];
  const result=await executeChatWorkflow(job,makeDeps({researchHistory:async()=>history,getChatState:async()=>({jobs:[],files:[],documents:[doc],legacyMessages:[],intake:{mode:'guided',version:1,fields}}),scholarAdapter:{search:async()=>assert.fail('summary must not search')},documentText:async()=>assert.fail('summary should reuse evidence'),generate:async({outputSchema,context})=>{calls.push(outputSchema.name);return {output:outputSchema.name.includes('plan')?{...plan('summarize'),queries:[]}:finalAnswer(context.sources)};}}));
  assert.equal(calls.length,2);assert.equal(result.stopReason,'researcher-requested-summary');assert.equal(result.statistics.acquired,0);
});

test('a budget pause before final reporting resumes without repeating discovery, screening or reading',async()=>{
  let searches=0,downloads=0,reads=0,screenings=0,reviews=0,approved=false;
  const deps=makeDeps({scholarAdapter:{search:async()=>{searches++;return {candidates:[candidate]};}},acquisitionAdapter:{acquire:async()=>{downloads++;return {bytes:Buffer.from('PDF'),receipt:{}};}},documentText:async()=>{reads++;return pages;},generate:async({outputSchema,context})=>{
    if(outputSchema.name.includes('plan'))return {output:{...plan('extend'),researchDimensions:['direct system']}};
    if(outputSchema.name.includes('screening')){screenings++;return {output:{candidateIds:['p1'],decisions:[]}};}
    if(outputSchema.name.includes('coverage')){reviews++;return {output:{...review(context.sources),coverage:review(context.sources).coverage.slice(0,1)}};}
    if(!approved)throw Object.assign(new Error('More context allowance needed'),{code:'MODEL_CONTEXT_BUDGET_EXCEEDED',details:{estimatedInputTokens:52000,maxOutputTokens:6000}});
    return {output:finalAnswer(context.sources)};
  }});
  let paused;
  await assert.rejects(executeChatWorkflow(job,deps),error=>{paused=error;return error.code==='CHAT_BUDGET_REQUIRED';});
  assert.equal(paused.budgetRequest.nextAction,'report');assert.equal(paused.resumeState.partialResult,undefined);
  approved=true;
  const result=await executeChatWorkflow({...job,budget:paused.budgetRequest.suggested,resumeState:JSON.parse(JSON.stringify(paused.resumeState))},deps);
  assert.equal(result.stopReason,'coverage-sufficient');assert.deepEqual({searches,downloads,reads,screenings,reviews},{searches:1,downloads:1,reads:1,screenings:1,reviews:1});
});
