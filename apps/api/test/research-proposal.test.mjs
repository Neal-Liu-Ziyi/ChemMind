import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareResearchProposal,proposalPlanningState,researchProposalReviewDraft,validateResearchProposalReview} from '../src/services/research-proposal-policy.mjs';
import {verifyChatAnswer,executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {validateResearchProgress} from '../src/services/research-progress-policy.mjs';
import {proposalQuote,researchProposalFixture} from '../../../tests/helpers/research-proposal-fixture.mjs';
const source={id:'S1',documentId:'D',setId:'SET',chunkId:'CH',title:'Synthetic source',text:proposalQuote,pages:[1]};
test('competing hypotheses retain exact sources and discriminating observations without scientific authority',()=>{
 const p=prepareResearchProposal(researchProposalFixture(),[source]);assert.equal(p.hypotheses.length,2);assert.equal(p.formalRecordsWritten,false);assert.equal(p.experiment.executionAuthority,'researcher-only');assert.equal(p.hypotheses[1].basis,'unsupported-hypothesis');assert.equal(p.hypotheses[0].evidence[0].verification,'exact-quote-only; relationship-unreviewed');
 const bad=researchProposalFixture();bad.hypotheses[0].evidence[0].quote='An invented source sentence';const missing=prepareResearchProposal(bad,[source]);assert.equal(missing.hypotheses[0].evidence.length,0);assert.equal(missing.warnings.length,1);
 const answer=verifyChatAnswer({answer:'Review these competing explanations.',citationIds:[],researchProposal:researchProposalFixture()},[source]);assert.equal(answer.citations.length,1);assert.equal(answer.researchProposal.id,p.id);
});
test('invalid hypothesis identity or incomplete decision criteria cannot become a plan',()=>{
 for(const mutate of [d=>d.hypotheses[1].id='H1',d=>d.hypotheses[1].statement=d.hypotheses[0].statement,d=>d.experiment.decisionCriteria.pop(),d=>d.experiment.controls=[],d=>d.experiment.strategy='automatic-execution']){const d=researchProposalFixture();mutate(d);assert.equal(prepareResearchProposal(d,[source]),null);}
});
test('formal review requires exact source identities and explicit confirmation, with confidence left unknown',()=>{
 const proposal=prepareResearchProposal(researchProposalFixture(),[source]),hypotheses=researchProposalReviewDraft(proposal),input={researcherConfirmed:true,reason:'Reviewed exact quotations and interpretation limits.',hypotheses};
 const checked=validateResearchProposalReview(input,proposal);assert.equal(checked.hypotheses[0].confidence,null);assert.equal(checked.hypotheses[0].evidence[0].relationship,'context');assert.equal(checked.experimentApproved,false);
 assert.throws(()=>validateResearchProposalReview({...input,researcherConfirmed:false},proposal));
 const forged=structuredClone(input);forged.hypotheses[0].evidence[0].id='foreign-source';assert.throws(()=>validateResearchProposalReview(forged,proposal),/does not match/);
 const altered=structuredClone(input);altered.hypotheses[0].evidence[0].quote='Changed quotation';assert.throws(()=>validateResearchProposalReview(altered,proposal),/原文不可/);
});
test('source-bound proposal fills the existing plan contract while manual corrections and stop remain authoritative',()=>{
 const proposal=prepareResearchProposal(researchProposalFixture(),[source]),refs=[{id:'proposal:JOB:S1',sourceId:'S1',kind:'literature-citation',basis:'literature'}];
 const context={brief:{fields:{question:{value:'Study measurement losses'}}},formalRecords:{experimentResults:0,hypotheses:0},sourceOptions:refs,researchProposal:{proposal,sources:refs}};
 const plan=deriveResearchProgress(context);assert.equal(plan.hypotheses.length,2);assert.equal(plan.nextAction.kind,'propose-experiment');assert.equal(plan.status,'awaiting-data');validateResearchProgress(plan,refs);
 const manual={state:{...plan,stageQuestion:'Keep the corrected goal',status:'stopped',decisionNote:'Waiting for collaborator'},automation:{overrides:['stageQuestion','status']}};
 const stopped=deriveResearchProgress(context,manual);assert.equal(stopped.stageQuestion,'Keep the corrected goal');assert.equal(stopped.status,'stopped');assert.equal(stopped.nextAction,null);
 assert.equal(proposalPlanningState(proposal,refs).baseline,undefined);
});
test('the real chat dispatcher returns generated proposal drafts without making another model call',async()=>{
 let calls=0;
 const result=await executeChatWorkflow({id:'J',projectId:'P',sequence:1,message:'Compare explanations and propose the next research experiment.',language:'en',attachmentIds:[],onlineAllowed:false},{loadState:async()=>({project:{name:'Fixture'},hypotheses:[],reactions:[],evidence:[]}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[]}),fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),progress:async()=>{},generate:async()=>{calls++;return {output:{intent:'answer',answer:'Here is a planning draft.',queries:[],fileIds:[],researchNotes:'',researchProposal:researchProposalFixture()}};}});
 assert.equal(calls,1);assert.equal(result.researchProposal.hypotheses.length,2);assert.equal(result.researchProposal.hypotheses[0].evidence.length,0);assert.equal(result.researchProposal.briefHash,null);
});
