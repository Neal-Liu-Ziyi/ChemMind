import test from 'node:test';
import assert from 'node:assert/strict';
import {projectResultSource,selectProjectResultSources} from '../src/services/project-result-sources.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {prepareResearchProposal,researchProposalReviewDraft,validateResearchProposalReview} from '../src/services/research-proposal-policy.mjs';
import {researchProposalFixture} from '../../../tests/helpers/research-proposal-fixture.mjs';
import {groupChatCitations} from '../src/services/chat-literature-report.mjs';
const record={id:'RES1',projectId:'P',experimentId:'EXP1',evidenceId:'E1',currentVersion:1,recordedAt:'2026-09-12T00:00:00Z',provenance:{recordContract:'measurement-result-v1',measurementInput:{sampleId:'SAMPLE-A',recordingMode:'historical-replay',observedAt:'2026-09-01T00:00:00Z',conditionsMode:'as-approved',summary:'Synthetic reviewed measurement.'},measurementAnalysis:{checks:[{metricName:'conversion',status:'measured',rawValue:0.2,rawUnit:'fraction',normalizedValue:20,normalizedUnit:'%',usable:true,flags:[]}],requiresReconciliation:false}}};
const proposalFrom=s=>{const p=researchProposalFixture();for(const h of p.hypotheses)h.evidence=[{sourceId:'S1',quote:'"normalizedValue":20',relationship:'supporting',rationale:'This synthetic value alone does not establish the explanation.'}];return p;};
test('measurement sources preserve raw values, versions and project scope and restrict invalid evidence',()=>{
 const s={...projectResultSource('P',record),id:'S1'};assert.equal(projectResultSource('OTHER',record),null);assert.match(s.text,/"rawValue":0.2/);assert.match(s.text,/"normalizedValue":20/);
 const grouped=groupChatCitations([s],[{id:'PAPER',title:s.title}]);assert.equal(grouped.summary.papers,0);assert.equal(grouped.summary.pageReferences,0);assert.equal(grouped.summary.otherReferences,0);assert.equal(grouped.summary.resultReferences,1);assert.equal(grouped.groups[0].documentId,null);
 const reordered={...record,provenance:{...record.provenance,measurementAnalysis:{requiresReconciliation:false,checks:record.provenance.measurementAnalysis.checks}}};assert.equal(projectResultSource('P',reordered).sourceHash,s.sourceHash);
 assert.equal(selectProjectResultSources('P',[{...record,id:'NEW',recordedAt:'2026-09-13',provenance:{...record.provenance,measurementInput:{...record.provenance.measurementInput,sampleId:'SAMPLE-B'}}},record],'compare SAMPLE-A',1)[0].resultId,'RES1');
 const proposal=prepareResearchProposal(proposalFrom(s),[{...s,usable:false}]);assert.equal(proposal.hypotheses[0].evidence[0].relationship,'context');assert.equal(proposal.hypotheses[0].evidence[0].resultVersion,1);
 const review={researcherConfirmed:true,reason:'Synthetic review',hypotheses:researchProposalReviewDraft(proposal)};review.hypotheses[0].evidence[0].relationship='supporting';assert.throws(()=>validateResearchProposalReview(review,proposal),/测量尚不可/);
});
test('data-only chat cites current results in one model call without paper search or fake page counts',async()=>{
 const message='分析 SAMPLE-A 的结果并提出下一轮竞争假设',job={id:'CHAT-data',projectId:'P',sessionId:'S',sequence:1,purpose:'auto',language:'zh',onlineAllowed:false,attachmentIds:[],message};let calls=0;
 const result=await executeChatWorkflow(job,{loadState:async()=>({project:{name:'Result research'},experimentResults:[record]}),getChatState:async()=>({intake:{mode:'started',version:1,fields:{}},jobs:[],files:[],documents:[],legacyMessages:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},searchLocal:async()=>assert.fail('No paper search'),capabilityStatus:async()=>assert.fail('No online search'),generate:async({context})=>{
  calls++;assert.equal(context.projectResultSources.length,1);const source=context.projectResultSources[0];assert.equal(source.id,'S1');assert.match(context.projectResultInstructions,/not papers/);assert.equal(source.documentId,undefined);
  return {output:{intent:'analysis',intentQuote:message,materialScope:'other',retrievalScope:'none',missingInformation:[],answer:'该记录的统一口径值为 20%，仍需比较控制条件 [S1]。',researchProposal:proposalFrom(source),queries:[],fileIds:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};
 }});
 assert.equal(calls,1);assert.equal(result.citations[0].kind,'project-result');assert.equal(result.researchProposal.hypotheses[0].evidence[0].evidenceId,'E1');assert.equal(result.statistics.pages,0);assert.equal(result.projectResultContext[0].resultVersion,1);assert.equal(result.searchExecution.localAttempts,0);
});
test('pre-result-binding checkpoints preserve their citation namespace during replay',async()=>{
 const message='Explain the previous result',job={id:'OLD',projectId:'P',sessionId:'S',sequence:1,purpose:'auto',language:'en',onlineAllowed:false,attachmentIds:[],message,resumeState:{version:2,observations:{},calls:{1:{schema:'research_chat_plan_v2',result:{output:{intent:'answer',intentQuote:message,retrievalScope:'none',queries:[],fileIds:[],answer:'The earlier response remains a bounded explanation.'}},metadata:{schema:'research_chat_plan_v2'}}}}};
 const result=await executeChatWorkflow(job,{loadState:async()=>({project:{name:'Result research'},experimentResults:[record]}),getChatState:async()=>({intake:{mode:'started',version:1,fields:{}},jobs:[],files:[],documents:[],legacyMessages:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},generate:async()=>assert.fail('Retain the cached response without rebinding S IDs')});
 assert.deepEqual(result.projectResultContext,[]);assert.equal(result.citations.length,0);
});
