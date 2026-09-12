import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {LocaleProvider} from '../src/v2/localization';
import {ResearchChatPage} from '../src/v2/ResearchChatPage';
import '../src/v2/research-chat.css';
import {checkExperimentalDesign} from '../../../packages/contracts/src/experiment-design-contracts.mjs';
import {auditResearchModeStrategy} from '../../api/src/services/research-mode-strategy-policy.mjs';
import {ExperimentsPage} from '../src/v2/ExperimentsPage';
import {validateMeasurementResult,assessMeasurementResult} from '@auto-r/contracts/measurement';
const empty=new URLSearchParams(location.search).has('empty');
const data={sessionId:'fixture-session',sessions:[{id:'fixture-session'}],jobs:[] as any[],files:[],documents:empty?[]:[{id:'D',title:'Imported catalyst study',doi:'10.1234/study',status:'ready',pageCount:3}],legacyMessages:[],intake:{mode:'started',version:1,fields:{}},researchNotes:''};
const reactionCards=sessionStorage.getItem('reaction-card-fixture');
const hybridTrace=sessionStorage.getItem('hybrid-trace-fixture');
const researchProposal=sessionStorage.getItem('research-proposal-fixture');
const researchDecision=sessionStorage.getItem('research-decision-fixture');
if(researchDecision)data.jobs.push({id:'CHAT-decision-fixture',projectId:'fixture',state:'completed',phase:'completed',sequence:1,message:'下一步应该做什么',progress:{},attachmentIds:[],result:{answer:'请查看下一步行动建议。',kind:'answer',researchNotes:'',citations:[],warnings:[],modelCalls:[],researchDecision:JSON.parse(researchDecision)},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
if(researchProposal)data.jobs.push({id:'CHAT-proposal-fixture',projectId:'fixture',state:'completed',phase:'completed',sequence:1,message:'比较竞争解释并提出下一步实验',progress:{},attachmentIds:[],result:{answer:'以下为合成测试候选，不是实验结果。',kind:'answer',researchNotes:'',citations:[],warnings:[],modelCalls:[],researchProposal:JSON.parse(researchProposal)},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
if(hybridTrace)data.jobs.push({id:'CHAT-hybrid-fixture',projectId:'fixture',state:'completed',phase:'completed',sequence:1,message:'Which papers discuss deactivation?',progress:{},attachmentIds:[],result:{answer:'已保留可核查的来源。',kind:'research',researchNotes:'',citations:[],warnings:[],modelCalls:[],chunkRetrieval:JSON.parse(hybridTrace)},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
if(reactionCards)data.jobs.push({id:'CHAT-reaction-fixture',projectId:'fixture',state:'completed',phase:'completed',sequence:1,message:'Show candidate structures',progress:{},attachmentIds:[],result:{answer:'Synthetic reaction candidate fixture.',kind:'answer',researchNotes:'',citations:[],warnings:[],modelCalls:[],reactionCandidates:JSON.parse(reactionCards)},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
let progress=JSON.parse(sessionStorage.getItem('progress-state')||'null')||{version:0,state:{stageQuestion:'',status:'planning',baseline:{description:'',basis:'unknown',sourceIds:[]},questions:[],hypotheses:[],nextAction:null,decisionNote:''},requiresReview:false,effectiveStatus:'planning',context:{contextHash:'fixture-context',brief:{version:1,fields:{question:{value:'Separate conversion and work-up loss.'}}},formalRecords:{evidence:0,hypotheses:0,experimentResults:0},sourceOptions:[]}};
window.fetch=async(input,options)=>{
  const url=String(input);
  if(url.includes('/reaction-candidates/')&&url.endsWith('/review')){
    const review=JSON.parse(sessionStorage.getItem('reaction-review-fixture')||'null');
    if(!review)return new Response(JSON.stringify({error:'No review fixture'}),{status:404});
    if(options?.method==='POST'){sessionStorage.setItem('reaction-review-request',JSON.stringify(JSON.parse(String(options.body))));review.receipt={records:{reactionId:'RXN-fixture'}};review.canReview=false;sessionStorage.setItem('reaction-review-fixture',JSON.stringify(review));}
    return new Response(JSON.stringify(review));
  }
  if(url.includes('/research-cycles')){
    let cycles=JSON.parse(sessionStorage.getItem('research-cycle-fixture')||'[]');
    if(options?.method==='POST'){
      const body=JSON.parse(String(options.body));sessionStorage.setItem('research-cycle-request',JSON.stringify({url,body}));
      cycles=url.endsWith('/stop')?cycles.map((c:any)=>({...c,state:'stopping'})):[{id:'CYCLE-fixture',session_id:'fixture-session',state:'active',reason:null,limits:body.limits,usage:{tokens:0,calls:0},rounds:[{ordinal:1,job_id:'JOB1',job_state:'queued',action_id:null,action_done:false,accounting_basis:null}]}];sessionStorage.setItem('research-cycle-fixture',JSON.stringify(cycles));
    }
    return new Response(JSON.stringify({cycles}));
  }
  if(url.endsWith('/record-driven-plans')){
    const records=JSON.parse(sessionStorage.getItem('record-selection-fixture')||'null');
    if(options?.method==='POST'){
      const body=JSON.parse(String(options.body));sessionStorage.setItem('record-selection-request',JSON.stringify(body));
      records.selectionId='RSEL-fixture';records.plans=[{selection_id:'RSEL-fixture',objective:body.objective}];sessionStorage.setItem('record-selection-fixture',JSON.stringify(records));
    }
    return new Response(JSON.stringify(records));
  }
  if(url.includes('/research-experiment-batches')){
    if(url.split('?')[0].endsWith('/research-experiment-batches'))return new Response(JSON.stringify({batches:JSON.parse(sessionStorage.getItem('experiment-batches-fixture')||'[]')}));
    const detail=JSON.parse(sessionStorage.getItem('experiment-batch-detail-fixture')||'null');if(!detail)return new Response(JSON.stringify({error:'Batch fixture missing'}),{status:404});
    if(options?.method==='POST'){
      const body=JSON.parse(String(options.body));sessionStorage.setItem('batch-control-request',JSON.stringify(body));
      detail.experiments=detail.experiments.map((e:any)=>body.experimentIds.includes(e.experimentId)?{...e,status:body.operation==='withdraw'?'withdrawn':'awaiting-result'}:e);
      detail.report.statuses.pending=detail.experiments.filter((e:any)=>e.status==='awaiting-result').length;detail.report.statuses.withdrawn=detail.experiments.filter((e:any)=>e.status==='withdrawn').length;detail.stateHash+='-new';detail.events.push({id:`EVENT-${detail.events.length+1}`,operation:body.operation,reason:body.reason});sessionStorage.setItem('experiment-batch-detail-fixture',JSON.stringify(detail));
    }
    return new Response(JSON.stringify(detail));
  }
  if(url.includes('/api/state')&&sessionStorage.getItem('experiment-state-fixture'))return new Response(sessionStorage.getItem('experiment-state-fixture'));
  if(url.includes('/experiment-raw-files/')&&url.endsWith('/preview'))return new Response(sessionStorage.getItem('measurement-import-fixture')||JSON.stringify({drafts:[],errors:[]}));
  if(url.includes('/measurement-results/')){
    const c=JSON.parse(sessionStorage.getItem('measurement-context-fixture')||'null');
    if(options?.method==='POST'){
      const body=JSON.parse(String(options.body));sessionStorage.setItem('measurement-request',JSON.stringify(body));
      try{const input=validateMeasurementResult(body.input,c.experiment.protocol),analysis=assessMeasurementResult(input,c.experiment.protocol);c.version++;c.contextHash=`measurement-context-${c.version}`;c.revisions.unshift({id:`MRV-${c.version}`,version:c.version,input,analysis,reason:body.reason});sessionStorage.setItem('measurement-context-fixture',JSON.stringify(c));const s=JSON.parse(sessionStorage.getItem('experiment-state-fixture'));s.experiments[0].status='completed';s.experiments[0].result={id:'RES-fixture',reactionId:null,hypothesisOutcome:analysis.primaryOutcome,reactionOutcome:'unknown',availableToSystemAt:new Date().toISOString()};sessionStorage.setItem('experiment-state-fixture',JSON.stringify(s));}catch(e){return new Response(JSON.stringify({error:(e as Error).message}),{status:400});}
    }
    return new Response(JSON.stringify(c));
  }
  if(url.includes('/research-experiment-plans/')){
    const plan=JSON.parse(sessionStorage.getItem('workspace-experiment-fixture')||'null');
    if(!plan)return new Response(JSON.stringify({pending:true}));
    const designCheck=checkExperimentalDesign(plan.input);plan.readiness={...designCheck,strategyAudit:auditResearchModeStrategy(plan.input,designCheck)};
    if(options?.method==='POST'){
      const body=JSON.parse(String(options.body)),requests=JSON.parse(sessionStorage.getItem('experiment-plan-requests')||'[]');requests.push({url,body});sessionStorage.setItem('experiment-plan-requests',JSON.stringify(requests));
      if(body.expectedVersion!==plan.version||body.contextHash!==plan.context.hash||plan.requiresReview&&!body.acknowledgeContextChange)return new Response(JSON.stringify({error:'The experiment context changed.'}),{status:409});
      if(url.endsWith('/approve')){
        if(plan.readiness.status!=='passed')return new Response(JSON.stringify({error:'The design still has unresolved inputs.'}),{status:409});
        const experiments=plan.input.design.runs.flatMap((r:any)=>Array.from({length:r.replicates},(_,i)=>({runId:r.id,replicate:i+1,experimentId:`EXP-${r.id}-${i+1}`})));
        plan.approval={id:'APP-fixture',records:{total:experiments.length,experiments}};
      }else{
        const reorder=(v:any):any=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,reorder(v[k])])):v;
        plan.input=reorder(body.input);plan.version++;plan.versionId=`EPV-fixture-${plan.version}`;plan.contextHash=plan.context.hash;plan.requiresReview=false;plan.approval=null;const checked=checkExperimentalDesign(plan.input);plan.readiness={...checked,strategyAudit:auditResearchModeStrategy(plan.input,checked)};plan.versions.unshift({version:plan.version,reason:'Fixture draft saved',actor:'researcher'});
      }
      sessionStorage.setItem('workspace-experiment-fixture',JSON.stringify(plan));
    }
    return new Response(JSON.stringify(plan));
  }
  if(url.includes('/research-proposals/')&&url.endsWith('/review')){
    const review=JSON.parse(sessionStorage.getItem('research-proposal-review-fixture')||'null');
    if(!review)return new Response(JSON.stringify({error:'No candidate in this test fixture'}),{status:404});
    if(options?.method==='POST'){
      const body=JSON.parse(String(options.body));sessionStorage.setItem('research-proposal-review-request',JSON.stringify(body));
      review.receipt={id:'RREV-fixture',createdAt:new Date().toISOString(),records:{hypotheses:body.hypotheses.map((h:any)=>({recordId:h.id})),evidence:[{recordId:'EVD-fixture'}]}};review.canReview=false;sessionStorage.setItem('research-proposal-review-fixture',JSON.stringify(review));
    }
    return new Response(JSON.stringify(review));
  }
  if(url.includes('/research-actions')){
    let actions=JSON.parse(sessionStorage.getItem('research-action-fixture')||'[]');
    if(options?.method==='POST'){
      sessionStorage.setItem('research-action-request',JSON.stringify({url,body:JSON.parse(String(options.body))}));
      if(url.endsWith('/cancel'))actions=actions.map((a:any)=>url.endsWith(`/${a.id}/cancel`)?{...a,state:'cancelled'}:a);
      sessionStorage.setItem('research-action-fixture',JSON.stringify(actions));
    }
    return new Response(JSON.stringify({actions}));
  }
  if(url.endsWith('/research-progress/history'))return new Response(JSON.stringify({versions:progress.version?[{version:progress.version,change_reason:'Saved planning fixture',created_at:new Date().toISOString()}]:[]}));
  if(url.endsWith('/research-progress')){
    const external=sessionStorage.getItem('progress-external-update');if(external){progress=JSON.parse(external);sessionStorage.removeItem('progress-external-update');}
    if(options?.method==='POST'){const body=JSON.parse(String(options.body));if(body.expectedVersion!==progress.version)return new Response(JSON.stringify({error:'Research state changed; reload before saving'}),{status:409});sessionStorage.setItem('progress-request',JSON.stringify(body));progress={...progress,version:progress.version+1,state:body.state,effectiveStatus:body.state.status};sessionStorage.setItem('progress-state',JSON.stringify(progress));}
    return new Response(JSON.stringify(progress));
  }
  if(options?.method==='POST'&&url.endsWith('/chat')){
    const payload=JSON.parse(String(options.body));sessionStorage.setItem('function-request',JSON.stringify(payload));
    const job={...payload,id:'CHAT-fixture',projectId:'fixture',state:'queued',phase:'queued',sequence:1,progress:{},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};data.jobs.push(job);
    return new Response(JSON.stringify(job));
  }
  return new Response(JSON.stringify(url.endsWith('/activities')?{activities:[],counts:{}}:url.includes('/activities/')?{activity:{state:'queued',elapsedMs:0},events:[],modelCalls:[],warnings:[]}:url.includes('literature-acquisitions')?{tasks:[]}:url.endsWith('/chat/sessions')?{sessions:data.sessions}:data),{headers:{'Content-Type':'application/json'}});
};
const project={id:'fixture',name:'苯甲酸乙酯合成条件优化',programId:'program',status:'active',mode:'research'} as any;
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LocaleProvider interfaceLanguage="zh" conversationLanguage="zh"><MemoryRouter>{new URLSearchParams(location.search).has('experiments')?<ExperimentsPage project={project}/>:<ResearchChatPage project={project}/>}</MemoryRouter></LocaleProvider></QueryClientProvider>);
