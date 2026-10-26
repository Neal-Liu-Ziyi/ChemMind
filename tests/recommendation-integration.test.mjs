import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

test('recommendations: isolated database scope, stock idempotency, fenced recovery, frozen history and outcomes',
 {skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:120000},async t=>{
 const dbName=`auto_r_recommendation_test_${Date.now()}`,serverUrl=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
 const admin=new pg.Pool({connectionString:serverUrl,connectionTimeoutMillis:5000});await admin.query(`CREATE DATABASE ${dbName}`);
 const url=new URL(serverUrl);url.pathname=`/${dbName}`;process.env.DATABASE_URL=url.href;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${dbName}`);}finally{await admin.end();}});
 assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,dbName);
 await (await import('../apps/api/src/repositories/research-state-repository.mjs')).initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),chat=await import('../apps/api/src/services/research-chat-service.mjs'),substrates=await import('../apps/api/src/repositories/substrate-exploration-repository.mjs'),policy=await import('../apps/api/src/services/substrate-exploration-policy.mjs');
 const repo=await import('../apps/api/src/repositories/recommendation-repository.mjs'),{executeRecommendation}=await import('../apps/api/src/services/recommendation-service.mjs'),{PRIORITY_DIMENSIONS}=await import('../apps/api/src/services/recommendation-policy.mjs');
 const project=(await research.createResearchProject({name:'Priority software fixture'})).project,other=(await research.createResearchProject({name:'Other isolated project'})).project;
 const settings=await repo.procurementSettings();assert.equal(settings.settings.currency,'USD');assert.equal(settings.settings.onlineQuotes,true);
 await repo.saveProcurementSettings(null,{settings:{country:'AU',currency:'AUD',onlineQuotes:false},expectedRevision:0});assert.equal((await repo.procurementSettings(project.id)).settings.currency,'AUD');
 await repo.saveProcurementSettings(project.id,{settings:{country:'CN',currency:'USD',onlineQuotes:false},expectedRevision:0});assert.equal((await repo.procurementSettings(other.id)).settings.country,'AU');
 assert.equal((await repo.procurementSettings(project.id)).settings.onlineQuotes,false);
 assert.equal((await db.query("SELECT policy->>'maxConcurrentRequests' AS capacity FROM provider_circuit_policies WHERE status='active' ORDER BY version DESC LIMIT 1")).rows[0].capacity,'4');
 await assert.rejects(repo.saveProcurementSettings(project.id,{settings:{country:'US'},expectedRevision:0}),/已被更新/);
 const q={name:'fixture',cas:'64-17-5',form:'neat',purity:'99%',amount:10,unit:'g',kind:'inventory',price:null,currency:'USD',date:new Date().toISOString().slice(0,10)};
 const imported=await repo.saveImport(project.id,'stock.csv',Buffer.from('fixture'),{rows:[q]});
 await repo.confirmImport(project.id,imported.id,[q]);await repo.confirmImport(project.id,imported.id,[q]);assert.equal((await repo.listQuotes(project.id)).length,1);
 const duplicate=await repo.saveImport(project.id,'renamed.csv',Buffer.from('fixture'),{rows:[q]});await repo.confirmImport(project.id,duplicate.id,[q]);assert.equal((await repo.listQuotes(project.id)).length,1);
 await repo.confirmImport(project.id,imported.id,[{...q,amount:6}]);assert.equal((await repo.listQuotes(project.id)).length,1);assert.equal((await repo.listQuotes(project.id))[0].amount,6);
 await assert.rejects(repo.confirmImport(other.id,imported.id,[q]),/不属于/);await assert.rejects(repo.procurementImport(other.id,imported.id),/不属于/);
 assert.equal((await repo.procurementImport(project.id,imported.id)).contents.toString(),'fixture');
 // The paste route persists the original quotation and cannot be confirmed in a different project.
 const {handleRecommendationRoutes}=await import('../apps/api/src/routes/recommendation-routes.mjs');let pasteResult;
 const pasted='CAS：62-53-3\n包装：500ml\n价格：68元';
 await handleRecommendationRoutes({method:'POST'},{},new URL(`http://localhost/api/projects/${project.id}/procurement/paste`),{json:(_res,_status,data)=>{pasteResult=data;return true;},readBinaryBody:async()=>Buffer.from(JSON.stringify({text:pasted}))});
 assert.equal(pasteResult.rows[0].price,68);assert.equal((await repo.procurementImport(project.id,pasteResult.id)).contents.toString(),pasted);
 await assert.rejects(repo.confirmImport(other.id,pasteResult.id,pasteResult.rows),/不属于/);
 await assert.rejects(repo.confirmImport(project.id,pasteResult.id,pasteResult.rows),/形态/);
 const job=await chat.submitChatMessage(project.id,{message:'Explore candidates',requestKey:'priority-fixture',onlineAllowed:false});
 const categories=policy.SUBSTRATE_CATEGORIES.filter(c=>c.id==='alcohols'),contract=policy.normalizeExplorationRequest({action:'start',intentQuote:job.message,goal:'Test fixture',fixedComponents:['fixture partner'],variableComponent:'alcohol',transformation:'fixture',categories,sourceScope:'project',constraints:[],targetPerCategory:5,repairRounds:0},{message:job.message,documentIds:[]}).contract;
 const origin=await substrates.createSubstrateExploration(project.id,{originJobId:job.id,requestKey:job.id,contract}),task=await substrates.claimSubstrateTask();
 const source={id:'S1',key:'fixture-source',title:'Software fixture',kind:'abstract',text:'Synthetic ethanol context for software testing only.'};
 const candidates=await policy.prepareSubstrateCandidates([{name:'Ethanol',smiles:'CCO',rationale:'Fixture',scopeFit:'fits',scopeReason:'Fixture',reactionSites:[],uncertainty:[],evidence:[{sourceId:'S1',quote:source.text,relation:'analogous'}]}],[source],contract,task.category);
 await substrates.completeSubstrateRound(task,candidates,{summary:'Fixture only',coverage:policy.assessCoverage(candidates,contract)},{},{repair:false});
 const run=await repo.enqueueRecommendation(project.id,'exploration',origin.id,{requestKey:'first'});assert.equal((await repo.enqueueRecommendation(project.id,'exploration',origin.id,{requestKey:'first'})).id,run.id);
 await assert.rejects(repo.getRecommendation(other.id,run.id),/不属于/);
 const claimed=await repo.claimRecommendation();await repo.recommendationCheckpoint(claimed,{saved:'checkpoint'});
 await repo.controlRecommendation(project.id,run.id,'pause');assert.equal(await repo.heartbeatRecommendation(claimed),false);await assert.rejects(repo.recommendationCheckpoint(claimed,{}),/停止/);
 await repo.controlRecommendation(project.id,run.id,'resume');const resumed=await repo.claimRecommendation();assert.equal(resumed.checkpoint.saved,'checkpoint');
 assert.equal(resumed.input.scoringVersion,'research-priority-v5-continuous');assert.ok(Object.values(resumed.input.weights).every(w=>w===1/6));
 const completed=await executeRecommendation(resumed,{generate:async({context})=>({model:'fixture',usage:{input_tokens:100,output_tokens:100},output:{assessments:context.candidates.map(c=>({candidateId:c.id,dimensions:context.rubric.filter(d=>d.key!=='cost').map(d=>({key:d.key,basis:'direct',reason:'Software fixture interpretation only.',sourceIds:[context.sources[0].id],assumptions:[],missing:[],criteria:d.criteria.map(s=>({key:s.key,score:17.5,reason:'Software fixture between reference anchors.',sourceIds:[context.sources[0].id]}))}))}))}})});
 assert.equal(completed.scale,100);assert.equal(completed.assessments[0].dimensions[0].score,70);
 assert.equal(completed.portfolio.actualCount,1);const view=await repo.getRecommendation(project.id,run.id);assert.equal(view.status,'completed');assert.equal(view.current,true);
 const {loadSchemeInput}=await import('../apps/api/src/repositories/research-scheme-repository.mjs');
 const schemeTask={projectId:project.id,explorationId:origin.id,targetKey:'fixture-target',request:{selectedIds:[]}};
 const schemeInput=await loadSchemeInput(schemeTask);assert.equal(schemeInput.priority.runId,run.id);assert.deepEqual(schemeInput.candidates.map(c=>c.id),completed.portfolio.selectedIds);
 assert.equal((await repo.enqueueRecommendation(project.id,'exploration',origin.id,{requestKey:'first'})).id,run.id);
 await assert.rejects(repo.controlRecommendation(project.id,run.id,'pause'),/状态/);
 await assert.rejects(db.query("UPDATE recommendation_runs SET result='{}' WHERE id=$1",[run.id]),/immutable/);
 const frozen=await repo.freezeRecommendation(project.id,run.id,{mode:'prospective',confirmedNoOutcomes:true});assert.equal((await repo.freezeRecommendation(project.id,run.id,{mode:'prospective',confirmedNoOutcomes:true})).id,frozen.id);
 const archive=await repo.frozenRecommendationSnapshot(project.id,run.id),{priorityHash}=await import('../apps/api/src/services/recommendation-policy.mjs');assert.equal(priorityHash(archive.snapshot),archive.snapshot_hash);
 // A cost-only refresh is a new immutable version and reuses scientific scores.
 await assert.rejects(repo.refreshRecommendationPrices(other.id,run.id),/不属于/);
 const refreshed=await repo.refreshRecommendationPrices(project.id,run.id,{requestKey:'prices-only'});
 assert.notEqual(refreshed.id,run.id);assert.equal((await repo.refreshRecommendationPrices(project.id,run.id,{requestKey:'prices-only'})).id,refreshed.id);
 const priceTask=await repo.claimRecommendation();assert.equal(priceTask.id,refreshed.id);
 const priceResult=await executeRecommendation(priceTask,{generate:async()=>{throw new Error('Price refresh must not rescore chemistry');}});
 assert.deepEqual(priceResult.assessments.map(a=>a.dimensions.filter(d=>d.key!=='cost')),completed.assessments.map(a=>a.dimensions.filter(d=>d.key!=='cost')));
 assert.deepEqual((await repo.getRecommendation(project.id,run.id)).result,view.result);
 assert.equal((await repo.getRecommendation(project.id,refreshed.id)).input.priceRefreshOf,run.id);
 assert.equal((await repo.frozenRecommendationSnapshot(project.id,run.id)).snapshot_hash,archive.snapshot_hash);
 await assert.rejects(db.query("UPDATE recommendation_freezes SET snapshot='{}' WHERE id=$1",[frozen.id]),/append-only/);
 const cid=view.result.assessments[0].candidateId,observation={candidateId:cid,experimentId:'E1',method:'NMR',conditions:'Fixture conditions only',status:'failed',observedAt:new Date(Date.now()+1000).toISOString(),actualCost:5,costCurrency:'USD'};
 await assert.rejects(repo.recordRecommendationObservation(project.id,run.id,{...observation,candidateId:'foreign'}),/本轮候选/);
 await assert.rejects(repo.recordRecommendationObservation(project.id,run.id,{...observation,observedAt:'2000-01-01'}),/早于/);
 await repo.recordRecommendationObservation(project.id,run.id,observation);await repo.recordRecommendationObservation(project.id,run.id,observation);
 assert.equal((await repo.getRecommendation(project.id,run.id)).observations.length,1);
 const revision=await repo.enqueueRecommendation(project.id,'exploration',origin.id,{requestKey:'after-outcomes'});assert.equal((await repo.getRecommendation(project.id,revision.id)).input.mode,'retrospective');assert.deepEqual((await repo.getRecommendation(project.id,run.id)).result,view.result);
 await repo.controlRecommendation(project.id,revision.id,'pause');
 await repo.confirmImport(project.id,imported.id,[{...q,amount:7}]);assert.equal((await repo.getRecommendation(project.id,run.id)).current,false);await assert.rejects(loadSchemeInput(schemeTask),/重新评分/);
 assert.equal((await repo.getRecommendation(project.id,revision.id)).current,false);
 await assert.rejects(repo.controlRecommendation(project.id,revision.id,'resume'),/重新评估/);
 await repo.confirmImport(project.id,imported.id,[{...q,amount:6}]);assert.equal((await repo.getRecommendation(project.id,run.id)).current,true);
 await repo.controlRecommendation(project.id,revision.id,'resume');
 // Persist more than the chat UI's 200-job limit: a collection is session-bound,
 // anchored to a historical turn, and must retain the first recommendation.
 const collectionRepo=await import('../apps/api/src/repositories/reaction-collection-repository.mjs');
 const molecule=(name,smiles)=>({name,smiles,canonicalSmiles:smiles,status:'validated'});
 const mkCard=(i)=>({id:`card${i}`,reactants:[molecule('fixed','CC'),molecule(`substrate${i}`,i%2?'CO':'CSSC')],variableReactantIndices:[1],product:{name:`product${i}`,smiles:'',status:'missing'},basis:'hypothesis',evidence:[],uncertainties:[],rationale:'Software fixture'});
 const session=(await db.query('SELECT session_id FROM research_chat_jobs WHERE id=$1',[job.id])).rows[0].session_id;
 await db.query(`INSERT INTO research_chat_jobs(id,project_id,session_id,message,request_key,request_hash,state,result)
  SELECT 'collection-'||i,$1,$2,'saved fixture','collection-'||i,'fixture-'||i,'completed',jsonb_build_object('reactionCandidates',jsonb_build_array($3::jsonb || jsonb_build_object('id','card'||i,'product',jsonb_build_object('name','product'||i,'smiles','','status','missing')))) FROM generate_series(1,205) i`,[project.id,session,mkCard(1)]);
 const anchor='collection-205',inventory=await collectionRepo.getReactionCollection(project.id,anchor);
 assert.equal(inventory.total,205);assert.equal(inventory.records[0].origins[0].jobId,'collection-1');
 assert.equal(inventory.scoringCandidates[0].name,'substrate1');
 assert.equal((await collectionRepo.getReactionCollection(project.id,'collection-3')).total,3);
 await assert.rejects(collectionRepo.getReactionCollection(other.id,anchor),/不属于/);
 assert.equal((await collectionRepo.loadReactionRecommendationJobs(project.id,'unrelated-session',999999)).length,0);
 const publicQuote={...q,name:'报价来源测试',sku:'S1',url:'https://supplier.example/item',source:{observedAt:'2026-10-23T00:00:00Z',excerpt:'Original supplier quotation',model:'fixture'}};
 const publicImport=await repo.saveImport(project.id,'public.json',Buffer.from(JSON.stringify(publicQuote)),{rows:[publicQuote],origin:'public-product-page'});
 const savedPublic=await repo.confirmImport(project.id,publicImport.id,[{...publicQuote,source:{excerpt:'tampered client evidence'}}]);
 assert.equal(savedPublic[0].source.excerpt,'Original supplier quotation');assert.equal(savedPublic[0].url,publicQuote.url);assert.equal(savedPublic[0].source.model,'fixture');
 const collectionRun=await repo.enqueueRecommendation(project.id,'conversation',anchor,{requestKey:'collection-assessment'});
 const collectionView=await repo.getRecommendation(project.id,collectionRun.id);assert.equal(collectionView.input.candidates.length,1);assert.equal(collectionView.input.candidates[0].recordIds.length,205);assert.equal(collectionView.current,true);
 // Project-wide selection includes earlier sessions only within this project and anchor.
 const assemblyRepo=await import('../apps/api/src/repositories/recommendation-assembly-repository.mjs');
 const secondSession=await (await import('../apps/api/src/repositories/research-chat-repository.mjs')).createChatSession(project.id);
 const addCard=async(id,p,s,smiles)=>db.query("INSERT INTO research_chat_jobs(id,project_id,session_id,message,request_key,request_hash,state,result) VALUES($1,$2,$3,'整理全部历史推荐实验方案',$1,$1,'completed',$4)",[id,p,s,{reactionCandidates:[{...mkCard(id),reactants:[molecule('fixed','CC'),molecule(id,smiles)]}]}]);
 await addCard('second-session-card',project.id,secondSession.id,'CCO');
 const savedSchemeResult={candidates:[{id:'saved-candidate',reactants:[molecule('fixed','CC'),molecule('second-session-card','CCO')]}],screenings:[{id:'saved-row',label:'Saved1',candidateId:'saved-candidate',parameters:{temperature:{value:'25',unit:'°C',basis:'researcher'}}}]};
 await db.query("INSERT INTO research_schemes(id,project_id,origin_job_id,request_key,version,target_key,request,status,conversation_input,result) VALUES('assembly-source',$1,'second-session-card','assembly-source',1,'assembly-test','{}','completed','{}',$2)",[project.id,savedSchemeResult]);
 const otherSession=await (await import('../apps/api/src/repositories/research-chat-repository.mjs')).createChatSession(other.id);
 await addCard('foreign-project-card',other.id,otherSession.id,'CCCO');
 await addCard('selection-anchor',project.id,secondSession.id,'O');
 const projectCollection=await collectionRepo.getReactionCollection(project.id,'selection-anchor',{scope:'project'});
 assert.equal(projectCollection.total,207);assert.equal(projectCollection.scoringCandidates.length,3);
 assert.equal((await collectionRepo.getReactionCollection(project.id,'selection-anchor')).total,2);
 assert.ok(!projectCollection.records.some(r=>r.origins.some(o=>o.jobId==='foreign-project-card')));
 await addCard('future-card',project.id,secondSession.id,'N');
 await db.query("INSERT INTO research_schemes(id,project_id,origin_job_id,request_key,version,target_key,request,status,conversation_input,result) VALUES('future-scheme',$1,'future-card','future-scheme',2,'assembly-test','{}','completed','{}',$2)",[project.id,savedSchemeResult]);
 const unchanged=await collectionRepo.getReactionCollection(project.id,'selection-anchor',{scope:'project'});assert.equal(unchanged.snapshotHash,projectCollection.snapshotHash);
 const selected=projectCollection.scoringCandidates.find(c=>c.name==='second-session-card');
 const payload={scope:'project',snapshotHash:projectCollection.snapshotHash,selectedIds:[selected.id],requestKey:'assemble-one'};
 const assembled=await assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',payload);
 assert.equal(assembled.selectedCount,1);assert.equal((await assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',payload)).id,assembled.id);
 const saved=await assemblyRepo.getRecommendationAssembly(project.id,assembled.id);assert.deepEqual(saved.result.candidates.map(c=>c.id),[selected.id]);assert.equal(saved.result.screenings.length,1);assert.deepEqual(saved.result.modelCalls,[]);
 assert.equal(saved.result.screenings[0].parameters.temperature.value,'25');assert.equal(saved.result.screenings[0].assemblySource.schemeId,'assembly-source');
 assert.equal((await assemblyRepo.listRecommendationAssemblies(project.id,'selection-anchor','project')).length,1);
 await assert.rejects(assemblyRepo.getRecommendationAssembly(other.id,assembled.id),/不属于/);
 await assert.rejects(assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',{...payload,snapshotHash:'stale'}),/清单已变化/);
 await assert.rejects(assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',{...payload,selectedIds:['foreign'],requestKey:'foreign'}),/不属于/);
 await assert.rejects(assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',{...payload,selectedIds:projectCollection.scoringCandidates.map(c=>c.id)}),/另一组选择/);
 const all=await assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',{...payload,selectedIds:projectCollection.scoringCandidates.map(c=>c.id),requestKey:'assemble-all'});assert.equal(all.coveredCount,3);
 let routePreview;
 await handleRecommendationRoutes({method:'GET'},{},new URL(`http://localhost/api/projects/${project.id}/recommendation-collections/selection-anchor?scope=project`),{json:(_res,_status,data)=>{routePreview=data;return true;}});
 assert.equal(routePreview.suggestedIds.length,3);assert.equal(routePreview.assemblies.length,2);
 await assert.rejects(handleRecommendationRoutes({method:'GET'},{},new URL(`http://localhost/api/projects/${project.id}/recommendation-collections/selection-anchor/assemble`),{}),/不支持/);
 let exported;await handleRecommendationRoutes({method:'GET'},{writeHead:()=>{},end:b=>{exported=b;}},new URL(`http://localhost/api/projects/${project.id}/recommendation-assemblies/${assembled.id}/export`),{});assert.equal(exported.subarray(0,2).toString(),'PK');
 // Selected history now enters the full durable scheme queue, with automatic scores.
 const generated=await assemblyRepo.generateRecommendationAssembly(project.id,assembled.id);
 assert.equal((await assemblyRepo.generateRecommendationAssembly(project.id,assembled.id)).schemeId,generated.schemeId);
 assert.equal((await assemblyRepo.getRecommendationAssembly(project.id,assembled.id)).schemeId,generated.schemeId);
 await assert.rejects(assemblyRepo.generateRecommendationAssembly(other.id,assembled.id),/不属于/);
 const schemes=await import('../apps/api/src/repositories/research-scheme-repository.mjs');
 const planned=await schemes.claimResearchScheme();assert.equal(planned.id,generated.schemeId);
 const selectedInput=await schemes.loadSchemeInput(planned);assert.deepEqual(selectedInput.candidates.map(c=>c.id),[selected.id]);assert.equal(planned.request.selectionMode,'all-selected');assert.equal(planned.request.outputFormat,'xlsx');
 const {reasoningOutput,frameOutput,screeningRow,source:fixtureSource}=await import('../apps/api/test/fixtures/research-scheme-fixtures.mjs');
 await (await import('../apps/api/src/services/research-scheme-service.mjs')).executeResearchScheme(planned,{
  retrieveSources:async()=>({sources:[fixtureSource],errors:[],execution:{local:'completed'}}),
  generate:async({outputSchema,context})=>({model:'fixture',usage:{input_tokens:10,output_tokens:10},output:outputSchema.name.includes('queries')?{queries:['fixture experimental conditions'],targets:(context.selectedSubstrates||[]).map(c=>({ref:c.ref,query:`fixture ${c.ref} experimental conditions`}))}:outputSchema.name.includes('hypotheses')?reasoningOutput:outputSchema.name.includes('frame')?frameOutput:{rows:[screeningRow()]}}),
 });
 const finished=await schemes.getResearchScheme(project.id,generated.schemeId);assert.equal(finished.status,'completed');assert.equal(finished.result.selectionProgress.processed,1);
 const autoScores=await repo.recommendationHistory(project.id,'scheme',generated.schemeId);assert.equal(autoScores.length,1);assert.equal(autoScores[0].status,'queued');
 const scoreInput=(await repo.getRecommendation(project.id,autoScores[0].id)).input;assert.deepEqual(scoreInput.candidates.map(c=>c.id),[selected.id]);assert.ok(scoreInput.screenings.length);
 // Real database writes from concurrent child pipelines must retain every row.
 const batchPlan=await assemblyRepo.generateRecommendationAssembly(project.id,all.id),batchTask=await schemes.claimResearchScheme();assert.equal(batchTask.id,batchPlan.schemeId);
 let activeModels=0,peakModels=0,modelCalls=0,arrivals=0,releasePair;
 const pair=new Promise(resolve=>{releasePair=resolve;});
 await (await import('../apps/api/src/services/research-scheme-service.mjs')).executeResearchScheme(batchTask,{
  selectedConcurrency:2,retrieveSources:async()=>({sources:[fixtureSource],errors:[],execution:{local:'completed'}}),
  generate:async({outputSchema,context})=>{
   activeModels++;peakModels=Math.max(peakModels,activeModels);modelCalls++;
   try{
    if(outputSchema.name.includes('hypotheses')&&++arrivals<=2){
     if(arrivals===2)releasePair();
     let timer;try{await Promise.race([pair,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('parallel model dispatch did not overlap')),5000);})]);}finally{clearTimeout(timer);}
    }
    return {model:'fixture',usage:{input_tokens:10,output_tokens:10},output:outputSchema.name.includes('queries')?{queries:['fixture shared conditions'],targets:context.selectedSubstrates.map(c=>({ref:c.ref,query:`fixture ${c.ref} conditions`}))}:outputSchema.name.includes('hypotheses')?reasoningOutput:outputSchema.name.includes('frame')?frameOutput:{rows:[screeningRow()]}};
   }finally{activeModels--;}
  }
 });
 const batchFinished=await schemes.getResearchScheme(project.id,batchPlan.schemeId);
 assert.equal(peakModels,2);assert.equal(batchFinished.status,'completed');assert.equal(batchFinished.result.selectionProgress.processed,3);
 assert.equal(batchFinished.budget.calls,modelCalls);assert.equal(batchFinished.budget.tokens,modelCalls*20);
 assert.equal(new Set(batchFinished.result.screenings.map(s=>s.candidateId)).size,3);
 // Adaptive scoring saves split membership and allowance together, then resumes
 // the existing run under its normal lease without losing completed leaves.
 const adaptiveId=(await repo.recommendationHistory(project.id,'scheme',batchPlan.schemeId))[0].id;
 await db.query("UPDATE recommendation_runs SET status='paused' WHERE status='queued' AND id<>$1",[adaptiveId]);
 const adaptive=await repo.claimRecommendation();assert.equal(adaptive.id,adaptiveId);
 adaptive.input.screenings=adaptive.input.candidates.map(c=>({candidateId:c.id,label:c.id,parameters:{workup:{value:'测试步骤 '.repeat(900),unit:'',basis:'researcher'}}}));
 await db.query('UPDATE recommendation_runs SET input=$2 WHERE id=$1',[adaptive.id,adaptive.input]);
 let interrupted=false;
 const adaptiveDeps={verifySources:async()=>{},retrieve:async()=>({sources:[],execution:{local:'fixture'}}),safetySearch:async()=>({sources:[]}),generate:async()=>{
  if(!interrupted){interrupted=true;throw new Error('fixture after splitting');}
  return {output:{assessments:[]},model:'fixture'};
 }};
 await assert.rejects(executeRecommendation(adaptive,adaptiveDeps),/fixture after splitting/);
 await repo.failRecommendation(adaptive,new Error('fixture after splitting'));
 const splitSnapshot=await repo.getRecommendation(project.id,adaptive.id);assert.ok(splitSnapshot.checkpoint.splits>0);
 assert.equal(splitSnapshot.max_calls,adaptive.max_calls+splitSnapshot.checkpoint.splits*3);
 await repo.controlRecommendation(project.id,adaptive.id,'resume');const continueAdaptive=await repo.claimRecommendation();
 const adaptiveResult=await executeRecommendation(continueAdaptive,adaptiveDeps);
 assert.equal(adaptiveResult.assessments.length,3);
 const adaptiveFinal=await repo.getRecommendation(project.id,adaptive.id);assert.equal(adaptiveFinal.status,'completed');assert.equal(adaptiveFinal.checkpoint.progress.processed,3);
 assert.ok(adaptiveFinal.used_calls<=adaptiveFinal.max_calls);
 // Context bindings are project-scoped derived records, never edits to chat history.
 const contextCard=(acid)=>({id:'CTX',reactants:[molecule('烯烃','C=C'),molecule('羧酸',acid)],variableReactantIndices:[1],product:{name:'产物待明确',status:'missing'},rationale:'Software fixture',uncertainties:[],evidence:[]});
 const insertContext=async(id,card,projectId=project.id)=>db.query("INSERT INTO research_chat_jobs(id,project_id,session_id,message,request_key,request_hash,state,result) VALUES($1,$2,$3,$4,$1,$1,'completed',$5)",[id,projectId,projectId===project.id?session:null,'基于之前的推荐讨论机理',{reactionCandidates:[card]}]);
 await insertContext('ctx-one',contextCard('CC(=O)O'));await insertContext('ctx-two',contextCard('CCC(=O)O'));
 const mechanism={id:'MECH',title:'竞争机理路径',reactants:[{name:'未指定烯烃'},{name:'未指定羧酸'}],product:{name:'推定产物'},rationale:'机理假设',uncertainties:[],evidence:[]};
 await insertContext('ctx-branch',mechanism);
 const ctx=await collectionRepo.getReactionCollection(project.id,'ctx-branch',{scope:'project'}),branch=ctx.researchBranches[0];
 assert.equal(branch.contextLink.status,'ambiguous');assert.equal(branch.contextLink.options.length,2);
 const choice={scope:'project',snapshotHash:ctx.snapshotHash,branchRecordId:branch.id,targetRecordId:branch.contextLink.options[0].recordId};
 await assert.rejects(collectionRepo.bindRecommendationContext(other.id,'ctx-branch',choice),/不属于/);
 await assert.rejects(collectionRepo.bindRecommendationContext(project.id,'ctx-branch',{...choice,snapshotHash:'old'}),/已变化/);
 await assert.rejects(collectionRepo.bindRecommendationContext(project.id,'ctx-branch',{...choice,targetRecordId:'foreign'}),/不属于/);
 await insertContext('ctx-future',contextCard('CCCC(=O)O'));
 const future=await collectionRepo.getReactionCollection(project.id,'ctx-future',{scope:'project'});
 await assert.rejects(collectionRepo.bindRecommendationContext(project.id,'ctx-branch',{...choice,targetRecordId:future.records.find(r=>r.origins.some(o=>o.jobId==='ctx-future')).id}),/不属于/);
 const original=(await db.query('SELECT result FROM research_chat_jobs WHERE id=$1',['ctx-branch'])).rows[0].result;
 let linkedResponse;
 await handleRecommendationRoutes({method:'POST'},{},new URL(`http://localhost/api/projects/${project.id}/recommendation-collections/ctx-branch/context`),{json:(_res,_status,data)=>{linkedResponse=data;return true;},readBinaryBody:async()=>Buffer.from(JSON.stringify(choice))});
 assert.equal(linkedResponse.linked,true);
 const linked=await collectionRepo.getReactionCollection(project.id,'ctx-branch',{scope:'project'});
 assert.equal(linked.researchBranches[0].contextLink.method,'researcher');assert.notEqual(linked.snapshotHash,ctx.snapshotHash);
 assert.deepEqual((await db.query('SELECT result FROM research_chat_jobs WHERE id=$1',['ctx-branch'])).rows[0].result,original);
 const associated=linked.scoringCandidates.find(c=>c.relatedBranches.length);
 const branchAssembly=await assemblyRepo.createRecommendationAssembly(project.id,'ctx-branch',{scope:'project',snapshotHash:linked.snapshotHash,selectedIds:[associated.id],requestKey:'with-branch'});
 const branchResult=(await assemblyRepo.getRecommendationAssembly(project.id,branchAssembly.id)).result;
 assert.equal(branchResult.researchBranches.length,1);assert.equal(branchResult.candidates.length,1);
 const legacyCandidate={id:'legacy-mechanism',name:mechanism.title,reactants:mechanism.reactants,products:[mechanism.product],rationale:mechanism.rationale,origins:[{jobId:'ctx-branch',message:'基于之前的推荐讨论机理'}]};
 const legacySubstrates=branchResult.candidates.map(({relatedBranches,...c})=>c);
 const legacyResult={...branchResult,researchBranches:[],candidates:[...legacySubstrates,legacyCandidate],allCandidates:[...legacySubstrates,legacyCandidate],selectionProgress:{total:2,processed:0,generated:0,items:[{candidateId:associated.id,name:associated.name,status:'pending'},{candidateId:legacyCandidate.id,name:legacyCandidate.name,status:'pending'}]}};
 await db.query("INSERT INTO research_schemes(id,project_id,origin_job_id,request_key,version,target_key,request,status,conversation_input,result) VALUES('legacy-branch-scheme',$1,'ctx-branch','legacy-branch-scheme',100,'legacy-branch',$2,'paused','{}',$3)",[project.id,{selectionMode:'all-selected'},legacyResult]);
 const legacyView=await schemes.getResearchScheme(project.id,'legacy-branch-scheme');
 assert.equal(legacyView.status,'paused');assert.equal(legacyView.result.selectionProgress.total,1);
 assert.equal(legacyView.result.researchBranches.length,1);assert.equal(legacyView.result.researchBranches[0].contextLink.status,'linked');
 assert.equal((await repo.loadOrigin(project.id,'scheme','legacy-branch-scheme')).candidates.length,1);
 assert.deepEqual((await db.query('SELECT result FROM research_schemes WHERE id=$1',['legacy-branch-scheme'])).rows[0].result,legacyResult);
 await assert.rejects(collectionRepo.bindRecommendationContext(project.id,'ctx-branch',choice),/已变化/);
 const priorMode=(await db.query('SELECT mode FROM projects WHERE id=$1',[project.id])).rows[0].mode;
 await db.query("UPDATE projects SET mode='public-sandbox' WHERE id=$1",[project.id]);await assert.rejects(assemblyRepo.createRecommendationAssembly(project.id,'selection-anchor',{...payload,requestKey:'blocked'}),/active research/);await db.query('UPDATE projects SET mode=$2 WHERE id=$1',[project.id,priorMode]);
 await db.query("UPDATE projects SET mode='public-sandbox' WHERE id=$1",[other.id]);await assert.rejects(repo.saveQuotes(other.id,[q]),/active research/);
 await db.query("UPDATE substrate_explorations SET status='superseded' WHERE id=$1",[origin.id]);const stale=await repo.getRecommendation(project.id,run.id);assert.equal(stale.current,false);assert.ok(stale.sourceWarning);
 });
