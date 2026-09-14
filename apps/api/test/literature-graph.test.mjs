import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from '../src/services/literature-graph-policy.mjs';
import {retrieveLiteratureGraphChunks,verifyLiteratureGraphBindings} from '../src/services/literature-graph-service.mjs';
import {retrieveHybridChunks} from '../src/services/hybrid-chunk-service.mjs';
import {retrieveWorkspaceAgenticChunks} from '../src/services/workspace-agentic-retrieval.mjs';
import {sourceUnit,modelEvidenceSource} from '../src/services/evidence-context-policy.mjs';
import {createRoleEntryBinding,roleEntryCandidates} from '../src/services/semantic-role-entry-policy.mjs';
const row=(id,text,page)=>({id,document_id:'D',chunk_set_id:'S',extraction_id:'X',eligible:true,kind:'paragraph',ordinal:page,section_path:['Results'],retrieval_text:text,source_objects:{locators:[{pageNumber:page}]}});
const rows=[row('A','Benzoic acid was examined in the reported series.',1),row('B','The assay used an external calibration.',2)];
const evidence=(r)=>({documentId:'D',setId:'S',extractionId:'X',chunkId:r.id,quote:r.retrieval_text,startUtf16:0,endUtf16:r.retrieval_text.length,pages:[r.ordinal]});
const card={documentId:'D',setId:'S',extractionId:'X',excerpts:rows.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[{id:'ENTRY',status:'active',reviewStatus:'unreviewed',origin:'unclear',binding:'explicit-continuation',sourceFingerprint:'FP',evidence:evidence(rows[0]),evidenceUnits:rows.map(evidence)}]}};
test('reviewed role associations reach an entry through its explicit edge without merging another entry',async()=>{
 const input=[row('K','We used ethanol as the reaction solvent.',2),row('A','An isolated yield of 75% was recorded.',3),row('B','A different experiment gave 10%.',4)];
 const entries=[{...card.observations.experiments[0],evidence:evidence(input[1]),evidenceUnits:[evidence(input[1])]},
  {...card.observations.experiments[0],id:'OTHER',evidence:evidence(input[1]),evidenceUnits:input.slice(1).map(evidence)}];
 const c={...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:entries}},start=input[0].retrieval_text.indexOf('ethanol');
 const role={id:'R',draftId:'DRAFT',reviewStatus:'reviewed-source-interpretation',review:{id:'REVIEW',version:1},subjectText:'ethanol',statedRole:'solvent',usageContext:'reaction',assertion:'affirmed',origin:'this-study',basis:'explicit',evidence:{...evidence(input[0]),subjectStartUtf16:start,subjectEndUtf16:start+7}};
 const candidate=roleEntryCandidates({role,card:c,rows:input}).find(e=>e.entryId==='ENTRY');role.entryAssociation={reviewId:'ASSIGN',reviewVersion:1,binding:createRoleEntryBinding({role,card:c,rows:input,entryId:'ENTRY',expectedEntryHash:candidate.entryHash,confirmed:true})};
 const graph=buildLiteratureSourceGraph([c],input,[role]);
 const result=await retrieveLiteratureGraphChunks('P',{queryText:'ethanol solvent',provenanceOnly:true},{rows:async()=>input,cards:async()=>({cards:[c],reviewedRoles:[role]})});
 assert.ok(result.rows.some(r=>r.id==='A'));assert.ok(result.rows.every(r=>r.id!=='B'));const hit=result.rows.find(r=>r.id==='A');assert.equal(hit.graphBinding.path.entryId,'entry:D:ENTRY');assert.ok(hit.graphBinding.path.path.some(id=>graph.edges.find(e=>e.id===id)?.relationship==='interpreted-role-for-entry'));assert.deepEqual(hit.graphBinding.anchorChunkIds,['K']);
 await verifyLiteratureGraphBindings('P',result.rows,null,{load:async()=>({rows:input,graph})});
 assert.equal(hit.graphBinding.roleScope.claims[0].evidence.chunkId,'K');assert.equal(hit.graphBinding.roleScope.claims[0].entryAssociation.entryId,'ENTRY');
 assert.ok(!traverseLiteratureSourceGraph(graph,{queryText:'entry:D:ENTRY',maxSeeds:1,provenanceOnly:true}).sourceIds.includes('B'));
 const unlinked={...role};delete unlinked.entryAssociation;const without=buildLiteratureSourceGraph([c],input,[unlinked]);assert.ok(!traverseLiteratureSourceGraph(without,{queryText:'ethanol solvent',provenanceOnly:true}).sourceIds.includes('A'));
 const reviewed=await retrieveLiteratureGraphChunks('P',{queryText:'ethanol solvent',reviewedOnly:true},{rows:async()=>input,cards:async()=>({cards:[c],reviewedRoles:[role]})});assert.ok(reviewed.rows.some(r=>r.id==='A'));assert.ok(reviewed.trace.seeds.every(id=>id.startsWith('reviewed-role:')));await verifyLiteratureGraphBindings('P',reviewed.rows,null,{load:async()=>({rows:input,graph})});
 assert.deepEqual(traverseLiteratureSourceGraph(without,{queryText:'isolated yield',reviewedOnly:true}).sourceIds,[]);
});
test('fully matching role queries survive tied paragraph seeds without boosting partial roles',()=>{
 const input=[...Array.from({length:8},(_,i)=>row(`A${i}`,'Three different catalysts are discussed; catalyst preparation varies.',1)),row('Z','Three different catalysts were used as catalysts.',2)];
 const c={...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[]}},g=buildLiteratureSourceGraph([c],input);
 const walk=traverseLiteratureSourceGraph(g,{queryText:'three different catalysts catalyst',maxSeeds:1});assert.equal(walk.seeds[0].startsWith('role:'),true);assert.ok(walk.sourceIds.includes('Z'));
 const partial=traverseLiteratureSourceGraph(g,{queryText:'catalyst preparation varies',maxSeeds:1});assert.equal(partial.seeds[0],'chunk:A0');
 const noRole=traverseLiteratureSourceGraph(g,{queryText:'three different',maxSeeds:1});assert.equal(noRole.seeds[0],'chunk:A0');
 assert.equal(traverseLiteratureSourceGraph(g,{queryText:'three different catalysts catalyst',provenanceOnly:true}).seeds.length,0);
 assert.deepEqual(traverseLiteratureSourceGraph(g,{queryText:'methanol catalyst'}).seeds,[]);
});
test('generated section names cannot create original chemical mention hubs',()=>{
 const heading='Ethanol',body='An analytical method.',text=`${heading}\n\n${body}`,r={...row('A',text,2),section_path:[heading],segments:[{role:'section-context',startUtf16:0,endUtf16:heading.length},{startUtf16:heading.length+2,endUtf16:text.length,member:{exactText:body,locators:[{pageNumber:2}]}}]};
 const g=buildLiteratureSourceGraph([{...card,excerpts:[{chunkId:'A',text}],observations:{experiments:[]}}],[r]);assert.equal(g.nodes.some(n=>n.kind==='entity'),false);
});
test('role graph claims retain occurrence-level analytical roles without chemical or experiment assignment',async()=>{
 const input=[row('R','Ethanol was used as an internal standard for GC.',2),row('OTHER','Ethanol was used as a solvent in a separate reaction.',3)];
 const roleCard={...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[]}};
 const graph=buildLiteratureSourceGraph([roleCard],input),claims=graph.nodes.filter(n=>n.kind==='stated-role');
 assert.equal(claims.length,2);const analytical=claims.find(n=>n.properties.statedRole==='internal-standard');assert.equal(analytical.properties.usageContext,'analytical');
 assert.equal(analytical.properties.identityStatus,'unresolved');assert.equal(analytical.properties.experimentAssignment,'unresolved');assert.equal(analytical.properties.reviewStatus,'unreviewed');
 assert.ok(graph.edges.filter(e=>e.source===analytical.id||e.target===analytical.id).every(e=>e.relationship==='has-role-source'&&e.target==='chunk:R'));
 assert.deepEqual(traverseLiteratureSourceGraph(graph,{queryText:analytical.id,maxSeeds:1}).sourceIds,['R']);
 assert.deepEqual(traverseLiteratureSourceGraph(graph,{queryText:'internal-standard',provenanceOnly:true}).sourceIds,[]);
 const result=await retrieveLiteratureGraphChunks('P',{queryText:analytical.id,maxResults:10},{rows:async()=>input,cards:async()=>({cards:[roleCard]})});
 const hit=result.rows.find(r=>r.id==='R');assert.ok(hit.graphQuote.includes('internal standard'));assert.equal(hit.graphBinding.entryScope,null);
 await verifyLiteratureGraphBindings('P',result.rows,null,{load:async()=>({rows:input,graph})});
 assert.equal(buildLiteratureSourceGraph([{...roleCard,observations:{roleStatements:[{statedRole:'catalyst'}]}}],input).hash,graph.hash);
});
test('graph entry provenance rejects the wrong page within a valid multipage envelope',()=>{
 const text='Earlier page.\n\nMeasured result.',input=row('A',text,1);
 input.source_objects.locators=[{pageNumber:1},{pageNumber:2}];input.segments=[{startUtf16:0,endUtf16:13,member:{locators:[{pageNumber:1}]}},{startUtf16:15,endUtf16:text.length,member:{locators:[{pageNumber:2}]}}];
 const source={...evidence(input),quote:'Measured result.',startUtf16:15,endUtf16:text.length,pages:[1]};
 const c={...card,excerpts:[{chunkId:'A',text}],observations:{experiments:[{...card.observations.experiments[0],evidence:source,evidenceUnits:[source]}]}};
 assert.equal(buildLiteratureSourceGraph([c],[input]).nodes.some(n=>n.kind==='candidate-entry'),false);
 source.pages=[2];assert.equal(buildLiteratureSourceGraph([c],[input]).nodes.some(n=>n.kind==='candidate-entry'),true);
});
test('a Chinese full chemical name cannot seed a graph path for its embedded shorter name',()=>{
 const localRows=[row('A','本条目列出了苯甲醇。',1),rows[1]];
 const localCard={...card,excerpts:localRows.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[{...card.observations.experiments[0],evidence:evidence(localRows[0]),evidenceUnits:localRows.map(evidence)}]}};
 const graph=buildLiteratureSourceGraph([localCard],localRows);
 assert.equal(graph.nodes.some(n=>n.id==='entity:methanol'),false);
 assert.deepEqual(traverseLiteratureSourceGraph(graph,{queryText:'甲醇',provenanceOnly:true}).sourceIds,[]);
 assert.ok(traverseLiteratureSourceGraph(graph,{queryText:'苯甲醇',provenanceOnly:true}).sourceIds.includes('B'));
});
test('bounded source paths reach a non-keyword note without asserting chemical experiment relationships',()=>{
 const graph=buildLiteratureSourceGraph([card],rows),result=traverseLiteratureSourceGraph(graph,{queryText:'benzoic acid',maxSeeds:1,maxHops:3});
 assert.ok(result.sourceIds.includes('B'));assert.equal(result.paths.find(p=>p.id==='chunk:B').hops,3);assert.ok(!rows[1].retrieval_text.includes('benzoic'));assert.ok(graph.edges.every(e=>['mentioned-in','has-source'].includes(e.relationship)));assert.equal(graph.nodes.find(n=>n.kind==='candidate-entry').properties.scientificValidation,'not-performed');
 const noEntry=buildLiteratureSourceGraph([{...card,observations:{experiments:[]}}],rows);assert.ok(!traverseLiteratureSourceGraph(noEntry,{queryText:'benzoic acid',maxSeeds:1}).sourceIds.includes('B'));
 assert.equal(buildLiteratureSourceGraph([{...card,excerpts:[...card.excerpts].reverse()}],[...rows].reverse()).hash,graph.hash);
});
test('excluded anchors remain traversable while output stays scoped and source-path bindings reject later reviews',async()=>{
 let currentCard=structuredClone(card);
 const deps={rows:async()=>rows,cards:async()=>({cards:[currentCard]})};
 const result=await retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D'],excludeIds:['A']},deps);
 assert.deepEqual(result.rows.map(r=>r.id),['B']);
 assert.ok(result.rows[0].graphBinding.path.hops>0);
 const loader={load:async()=>({rows,graph:buildLiteratureSourceGraph([currentCard],rows)})};
 await verifyLiteratureGraphBindings('P',result.rows,null,loader);
 await assert.rejects(verifyLiteratureGraphBindings('P',result.rows.map(r=>({...r,graphBinding:{...r.graphBinding,version:'literature-source-graph-v1'}})),null,loader),{code:'PAPER_SOURCE_CHANGED'});
 const unit=sourceUnit(result.rows[0]);assert.ok(unit.graphBinding);assert.equal(unit.retrievalBasis.channel,'source-graph');
 assert.equal(modelEvidenceSource({text:unit.text,evidenceUnits:[unit]}).evidenceUnits[0].graphBinding,undefined);
 await verifyLiteratureGraphBindings('P',[{...unit,documentId:'D'}],null,loader);
 await assert.rejects(verifyLiteratureGraphBindings('P',[{...result.rows[0],graphBinding:{...result.rows[0].graphBinding,path:{...result.rows[0].graphBinding.path,hops:99}}}],null,loader),{code:'PAPER_SOURCE_CHANGED'});
 currentCard.observations.experiments[0].reviewVersion=1;
 await assert.rejects(verifyLiteratureGraphBindings('P',result.rows,null,loader),{code:'PAPER_SOURCE_CHANGED'});
});
test('hybrid and agentic graph paths survive fusion and checkpoints but never a changed entry binding',async()=>{
 let currentCard=structuredClone(card),saved;
 const graph=(p,r)=>retrieveLiteratureGraphChunks(p,r,{rows:async()=>rows,cards:async()=>({cards:[currentCard]})});
 const verify=(p,r)=>verifyLiteratureGraphBindings(p,r,null,{load:async()=>({rows,graph:buildLiteratureSourceGraph([currentCard],rows)})});
 const deps={currentRows:async()=>rows,graph,verifyGraphBindings:verify,graphEnabled:true,keyword:async()=>({rows:[{...rows[0],rank:1}]}),dense:async()=>({rows:[]})};
 const hybrid=await retrieveHybridChunks('P',{queryText:'benzoic acid',channels:['keyword','graph']},deps);
 assert.equal(hybrid.retrievalTrace.fusion.channels.graph.status,'completed');
 assert.ok(hybrid.rows.find(r=>r.id==='B').retrievalRanks.graph);
 assert.ok(hybrid.rows.find(r=>r.id==='B').graphBinding);
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'benzoic acid',documentIds:['D'],onAgenticCheckpoint:async s=>{saved=s;if(s.rounds.length===1&&!s.inFlight)throw new Error('Saved graph checkpoint');}},deps),/Saved graph checkpoint/);
 assert.ok(saved.rounds[0].rows.some(r=>r.graphBinding));
 const resumed=await retrieveWorkspaceAgenticChunks('P',{queryText:'benzoic acid',documentIds:['D'],agenticState:saved},deps);
 assert.equal(resumed.retrievalTrace.fusion.channels.graph.status,'completed');
 assert.equal(resumed.retrievalTrace.agentic.resumedRounds,1);
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'benzoic acid',documentIds:['D'],agenticState:saved},{...deps,graphMode:'reviewed'}),{code:'PAPER_SOURCE_CHANGED'});
 currentCard.observations.experiments[0].status='retracted';
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'benzoic acid',documentIds:['D'],agenticState:saved},deps),{code:'PAPER_SOURCE_CHANGED'});
});
test('retracted entries, wrong quotes/pages and stale sets cannot carry a graph path',()=>{
 for(const change of [{status:'retracted'},{evidenceUnits:[{...evidence(rows[0]),quote:'invented quote'}]},{evidenceUnits:[{...evidence(rows[0]),pages:[99]}]},{evidenceUnits:[{...evidence(rows[0]),setId:'OLD'}]}]){
  const graph=buildLiteratureSourceGraph([{...card,observations:{experiments:[{...card.observations.experiments[0],...change}]}}],rows);assert.equal(graph.nodes.filter(n=>n.kind==='candidate-entry').length,0);
 }
 assert.equal(buildLiteratureSourceGraph([{...card,setId:'OLD'}],rows).nodes.length,0);
});
test('co-mentioned chemical names do not become a bridge to unrelated experiments',()=>{
 const input=[row('C','Benzoic acid and ethanol are mentioned together.',1),row('D','Ethanol was used in an unrelated study.',2)];
 const graph=buildLiteratureSourceGraph([{...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[]}}],input);
 assert.deepEqual(traverseLiteratureSourceGraph(graph,{queryText:'benzoic acid',maxSeeds:1}).sourceIds,['C']);
});
test('direct keyword seeds retain a distinct entry provenance path without merging entries',async()=>{
 const input=[rows[0],row('B','Benzoic acid assay used an external calibration.',2),row('C','An unrelated experiment reported a different result.',3)];
 const entries=[{...card.observations.experiments[0],evidenceUnits:input.slice(0,2).map(evidence)},
  {...card.observations.experiments[0],id:'OTHER',evidence:evidence(input[1]),evidenceUnits:input.slice(1).map(evidence)}];
 const linkedCard={...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:entries}};
 const graph=buildLiteratureSourceGraph([linkedCard],input);
 // With only the first source as seed, a shared source must not bridge entries.
 const narrow=traverseLiteratureSourceGraph(graph,{queryText:'chunk:A',maxSeeds:1});
 assert.ok(!narrow.sourceIds.includes('C'));
 const result=await retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D'],provenanceOnly:true},{rows:async()=>input,cards:async()=>({cards:[linkedCard]})});
 const assay=result.rows.find(r=>r.id==='B');assert.ok(assay,'A direct keyword hit must not erase its separate entry path');
 assert.equal(assay.graphBinding.path.entryId,'entry:D:ENTRY');
 assert.deepEqual(assay.graphBinding.anchorChunkIds,['A']);
 await verifyLiteratureGraphBindings('P',result.rows,null,{load:async()=>({rows:input,graph})});
 const bounded=traverseLiteratureSourceGraph(graph,{queryText:'benzoic acid',maxNodes:1});
 assert.equal(bounded.paths.length,1);assert.equal(bounded.limited,true);
});
test('evaluation adapter keeps project/document scope, skips empty reads and rejects concurrent review changes',async()=>{
 await assert.rejects(retrieveLiteratureGraphChunks('P',{queryText:''},{rows:()=>assert.fail('Invalid query must not read sources')}),/Invalid literature graph query/);
 let reads=0;const result=await retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D']},{rows:async()=>rows,cards:async(p,ids)=>{reads++;assert.deepEqual(ids,['D']);return {cards:[card]};}});assert.equal(reads,2);assert.equal(result.trace.defaultRetrievalEnabled,false);assert.ok(result.rows.every(r=>r.document_id==='D'));
 const empty=await retrieveLiteratureGraphChunks('P',{queryText:'acid',documentIds:[]},{rows:async()=>rows,cards:()=>assert.fail('Empty scope must not become all papers')});assert.equal(empty.rows.length,0);
 reads=0;await assert.rejects(retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D']},{rows:async()=>rows,cards:async()=>({cards:[{...card,observations:{experiments:[{...card.observations.experiments[0],reviewVersion:++reads}]}}]})}),{code:'PAPER_SOURCE_CHANGED'});
});
test('provenance-only traversal does not spend its work budget on unlinked name mentions',async()=>{
 const input=[...rows,...Array.from({length:220},(_,i)=>row(`MENTION-${i}`,'Benzoic acid is mentioned without a source entry.',i+3))];
 const linked={...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text}))};
 const graph=buildLiteratureSourceGraph([linked],input);
 const result=await retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D'],provenanceOnly:true},{rows:async()=>input,cards:async()=>({cards:[linked]})});
 assert.ok(result.rows.some(r=>r.id==='B'),'Unlinked mentions must not starve a bounded entry path');
 assert.ok(result.rows.every(r=>!r.id.startsWith('MENTION-')));assert.equal(result.trace.limited,false);
 await verifyLiteratureGraphBindings('P',result.rows,null,{load:async()=>({rows:input,graph})});
 for(const queryText of ['levulinic acid','oleic acid']){
  const unrelated=await retrieveLiteratureGraphChunks('P',{queryText,documentIds:['D'],provenanceOnly:true},{rows:async()=>input,cards:async()=>({cards:[linked]})});
  assert.deepEqual(unrelated.rows,[],'A shared acid token must not seed a different explicit chemical identity');
 }
});
