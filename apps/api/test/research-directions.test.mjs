import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDirections,directionContinuation} from '../src/services/research-direction-policy.mjs';
import {executeDirectionReview} from '../src/services/research-direction-service.mjs';
import {source,branch,output,harness} from './fixtures/research-direction-fixtures.mjs';

test('direction comparison requires traceable support, constraints, an actual third-component role and test alternatives',()=>{
 const run=b=>prepareDirections({...output,branches:[{...branch,...b}]},[source]);
 assert.equal(run({}).branches[0].recommendation,'recommend');
 assert.equal(run({evidence:[{sourceId:'BAD',quote:source.text,relation:'supporting'}]}).branches[0].recommendation,'seek-evidence');
 assert.equal(run({evidence:[{sourceId:'S1',quote:'Fabricated evidence never appears in this source.',relation:'supporting'}]}).branches[0].evidence.length,0);
 assert.equal(run({constraintFit:'conflict'}).branches[0].recommendation,'defer');
 assert.equal(run({constraintFit:'unknown'}).branches[0].recommendation,'seek-evidence');
 assert.equal(run({productContribution:''}).branches[0].recommendation,'seek-evidence');
 assert.equal(run({alternativeOutcome:''}).branches.length,0);
 assert.deepEqual(prepareDirections({...output,branches:[]},[source]).branches,[]);
 const old={...run({}).branches[0],decision:'continued'};
 assert.equal(prepareDirections(output,[source],[old]).branches.length,0);
 assert.equal(prepareDirections({...output,branches:[{...branch,previousRef:'P1',hypothesis:'A paraphrase of the same branch.'}]},[source],[old]).branches.length,0);
 assert.equal(prepareDirections(output,[{...source,key:'new-evidence'}],[old]).branches.length,1);
 assert.match(directionContinuation(old),/新项目的目标/);
 assert.match(directionContinuation(old,'en'),/Parent observations are background/);
});
test('automatic review stays project-scoped, checkpoints calls and never creates projects',async()=>{
 const h=harness(),result=await executeDirectionReview(h.task,h.deps);
 assert.equal(result.visible,true);assert.equal(h.state.calls.length,2);assert.equal(h.state.reservations,2);
 assert.deepEqual(h.state.scope,{sourceScope:'project',documentIds:['DOC']});
 assert.equal(result.formalRecordsWritten,false);assert.equal(h.state.finished[0].error,undefined);
 await executeDirectionReview(h.task,h.deps);
 assert.equal(h.state.calls.length,2,'Resumes completed stages without paying again');assert.equal(h.state.reads,1);
});
test('unchanged or unready projects cost no model calls, and no opportunity stays quiet',async()=>{
 const h=harness();await executeDirectionReview({...h.task,lastHash:h.snapshot.hash},h.deps);assert.equal(h.state.calls.length,0);
 h.snapshot.ready=false;await executeDirectionReview(h.task,h.deps);assert.equal(h.state.calls.length,0);
 const quiet=harness();quiet.deps.generate=async args=>({output:args.outputSchema.name.includes('queries')?{queries:[]}: {...output,branches:[]}});
 assert.equal((await executeDirectionReview(quiet.task,quiet.deps)).visible,false);assert.equal(quiet.state.reads,0);
});
test('sources changing mid-review never publish a direction',async()=>{
 const h=harness();h.deps.generate=async args=>{const result=await h.generate(args);h.snapshot.hash='changed';return result;};
 await assert.rejects(executeDirectionReview(h.task,h.deps),e=>e.code==='DIRECTION_SOURCE_CHANGED');
 assert.equal(h.state.finished.at(-1).result,null);assert.equal(h.state.calls.length,1);
 const expired=harness();expired.deps.verifySources=async()=>{throw Object.assign(new Error('Removed source'),{code:'PAPER_SOURCE_CHANGED'});};
 await assert.rejects(executeDirectionReview(expired.task,expired.deps),e=>e.code==='PAPER_SOURCE_CHANGED');
 assert.equal(expired.state.calls.length,1);
});
test('foreign document snippets cannot support a branch',async()=>{
 const h=harness();h.deps.retrieve=async()=>({sources:[{...source,documentId:'FOREIGN'}],errors:[],execution:{local:'completed'}});
 const result=await executeDirectionReview(h.task,h.deps);assert.equal(result.visible,false);assert.equal(result.branches[0].evidence.length,0);
});

test('continuous review uses authorized online sources without uploaded documents and fits the adapter budget',async()=>{
 const h=harness();h.snapshot.input.language='en';h.snapshot.input.documentIds=[];
 h.snapshot.input.automation={settings:{onlineAllowed:true},summaries:{substrates:{summary:'A long planning context. '.repeat(1600)}},sources:[]};
 h.deps.retrieve=async task=>{assert.equal(task.run.contract.sourceScope,'online');assert.equal(task.run.contract.acquisitionMode,'links-only');return {sources:[{...source,documentId:undefined,key:'https://example.org/paper',url:'https://example.org/paper',kind:'abstract'}],errors:[],execution:{local:'no-documents',online:'completed'}};};
 const {estimateModelInputTokens}=await import('@auto-r/agent');
 h.deps.generate=async args=>{assert.ok(estimateModelInputTokens({context:args.context,outputSchema:args.outputSchema,providerInputOverheadTokens:1500})+args.maxOutputTokens<=args.maxTotalTokens);return h.generate(args);};
 const result=await executeDirectionReview(h.task,h.deps);assert.equal(result.visible,true);
});
