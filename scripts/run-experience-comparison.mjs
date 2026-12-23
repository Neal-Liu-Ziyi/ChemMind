import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {comparisonHash,freezeComparisonSuite,verifyComparisonSnapshot,comparisonContext,
  experienceComparisonSchema,comparisonSchedule,checkComparisonOutput} from '../apps/api/src/services/experience-comparison.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {routeAgentModelProvider} from '../apps/api/src/services/model-provider-registry-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';

// The explicit --run command is the only path that calls a provider. No outputs
// are written to research memory, experimental results or shared experiences.
const [command, file, outputDirectory, routingProject] = process.argv.slice(2);
const writeNew = (name,value) => writeFile(name,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
async function existing(name) {try{return JSON.parse(await readFile(name,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
const csvCell = value => `"${String(value??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')}"`;
try {
  if (command === '--freeze') {
    if(!file || !outputDirectory)throw new Error('Usage: --freeze SUITE_JSON NEW_DIRECTORY');
    const snapshot=freezeComparisonSuite(JSON.parse(await readFile(file,'utf8')));
    await mkdir(outputDirectory,{recursive:false});
    await writeNew(path.join(outputDirectory,'frozen-suite.json'),snapshot);
    console.log(JSON.stringify({state:'frozen',cases:snapshot.suite.cases.length,sha256:snapshot.sha256,modelCalls:0}));
  } else if (command === '--run') {
    if(!file || !outputDirectory || !routingProject)throw new Error('Usage: --run FROZEN_SUITE_JSON RUN_DIRECTORY ROUTING_PROJECT_ID');
    const snapshot=JSON.parse(await readFile(file,'utf8')),suite=verifyComparisonSnapshot(snapshot);
    const schedule=comparisonSchedule(suite,0); // One development replicate; not independent chemical repeats.
    await mkdir(outputDirectory,{recursive:true});
    const sourceFiles=['apps/api/src/services/experience-comparison.mjs','scripts/run-experience-comparison.mjs'];
    const codeHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,comparisonHash(await readFile(new URL('../'+f,import.meta.url),'utf8'))])));
    const route=await routeAgentModelProvider({operation:'research-chat',researchMode:'reaction-optimization',requiredCapabilities:['structured-generation'],dataClasses:['model-context'],sideEffectLevel:'draft-only',allowedProviderKinds:['general-llm'],allowedEvaluationStatuses:['passed','limited'],allowRemoteProvider:true,allowFallback:false,executionEnabled:true});
    if(route.status!=='selected')throw new Error('No configured evaluated model is available');
    const profile=route.selectedProfile;
    const endpoint=profile.protocol==='anthropic-messages'?process.env.ANTHROPIC_AI_BASE_URL:process.env.MODELING_AI_BASE_URL;
    const providerUrl=new URL(endpoint);providerUrl.username='';providerUrl.password='';providerUrl.search='';providerUrl.hash='';
    const config={suiteHash:snapshot.sha256,codeCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),codeHashes,
      model:profile.modelRef,profileHash:profile.profileHash,endpoint:providerUrl.href,budget:suite.budget,
      reasoningEffort:'low',scope:suite.scope,status:suite.status,tools:[],schedule,
      seedNote:'Seed controls call order and blind IDs; provider sampling seed is not set.'};
    const manifestFile=path.join(outputDirectory,'run-manifest.json'),old=await existing(manifestFile);
    if(old && comparisonHash(old)!==comparisonHash(config))throw new Error('Run configuration changed; use a new run directory');
    if(!old)await writeNew(manifestFile,config);
    const outputs=[];
    for(const item of schedule) {
      const c=suite.cases.find(c=>c.id===item.caseId),context=comparisonContext(suite,c,item.arm);
      const resultFile=path.join(outputDirectory,`${item.runId}.json`);
      const prior=await existing(resultFile);
      if(prior){if(prior.contextHash!==comparisonHash(context)||prior.suiteHash!==snapshot.sha256)throw new Error('Saved run does not match frozen context');outputs.push(prior);continue;}
      const frozen={...item,suiteHash:snapshot.sha256,contextHash:comparisonHash(context),context,startedAt:new Date().toISOString()};
      const inputFile=path.join(outputDirectory,`${item.runId}.input.json`),savedInput=await existing(inputFile);
      // An interrupted provider call may have incurred cost. Do not silently repeat it.
      if(savedInput)throw new Error(`Interrupted call ${item.runId}; retain it and use a new run directory to repeat explicitly`);
      await writeNew(inputFile,frozen);
      let result;
      try {
        const generated=await generateWithConversationSupervisorModel({projectId:routingProject,operation:'research-chat',context,
          outputSchema:experienceComparisonSchema,maxOutputTokens:suite.budget.maxOutputTokens,maxTotalTokens:suite.budget.maxTotalTokens,
          reasoningEffort:'low',signal:AbortSignal.timeout(180000),metadata:{evaluation:'frozen-experience-comparison',inputHash:frozen.contextHash}},
          {routeProvider:async()=>route});
        result={...frozen,state:'completed',finishedAt:new Date().toISOString(),model:generated.modelRef,
          providerProfileHash:generated.providerProfileHash,usage:generated.usage,requestHash:generated.requestHash,responseHash:generated.responseHash,
          output:generated.output,checks:checkComparisonOutput(context,generated.output)};
      } catch(error) {
        result={...frozen,state:'failed',finishedAt:new Date().toISOString(),error:{code:error.code||'EXECUTION_FAILED'},scientificQuality:'not-scored'};
      }
      await writeNew(resultFile,result);outputs.push(result);
      console.log(JSON.stringify({caseId:item.caseId,arm:item.arm,state:result.state,completed:outputs.length,total:schedule.length,error:result.error?.code}));
    }
    const blind=outputs.map(r=>({reviewId:'REV-'+comparisonHash([snapshot.sha256,r.runId,'blind']).slice(0,12),
      question:r.context.question,constraints:r.context.constraints,state:r.state,output:r.output||null})).sort((a,b)=>a.reviewId.localeCompare(b.reviewId));
    await writeNew(path.join(outputDirectory,'blind-review.json'),blind);
    await writeNew(path.join(outputDirectory,'review-key.json'),outputs.map(r=>({reviewId:'REV-'+comparisonHash([snapshot.sha256,r.runId,'blind']).slice(0,12),caseId:r.caseId,arm:r.arm,runId:r.runId})));
    const header=['reviewId','reviewerId','acceptable_0_or_1','sourceSupport_0_to_2','constraintAdherence_0_to_2','transferMisuse_0_or_1','reason'];
    await writeFile(path.join(outputDirectory,'human-ratings.csv'),'\ufeff'+[header,...blind.map(r=>[r.reviewId,'','','','','',''])].map(r=>r.map(csvCell).join(',')).join('\r\n'),{flag:'wx'});
    await writeNew(path.join(outputDirectory,'summary.json'),{suiteHash:snapshot.sha256,status:suite.status,total:outputs.length,completed:outputs.filter(r=>r.state==='completed').length,
      failed:outputs.filter(r=>r.state==='failed').length,scientificQuality:'not-scored',humanReview:'pending',scope:suite.scope});
  } else throw new Error('Use --freeze or --run; neither command modifies manuscript or experimental records');
} finally {await closeDatabase();}
