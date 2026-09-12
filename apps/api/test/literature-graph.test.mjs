import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from '../src/services/literature-graph-policy.mjs';
import {retrieveLiteratureGraphChunks} from '../src/services/literature-graph-service.mjs';
const row=(id,text,page)=>({id,document_id:'D',chunk_set_id:'S',extraction_id:'X',eligible:true,kind:'paragraph',ordinal:page,section_path:['Results'],retrieval_text:text,source_objects:{locators:[{pageNumber:page}]}});
const rows=[row('A','Benzoic acid was examined in the reported series.',1),row('B','The assay used an external calibration.',2)];
const evidence=(r)=>({documentId:'D',setId:'S',extractionId:'X',chunkId:r.id,quote:r.retrieval_text,startUtf16:0,endUtf16:r.retrieval_text.length,pages:[r.ordinal]});
const card={documentId:'D',setId:'S',extractionId:'X',excerpts:rows.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[{id:'ENTRY',status:'active',reviewStatus:'unreviewed',origin:'unclear',binding:'explicit-continuation',sourceFingerprint:'FP',evidence:evidence(rows[0]),evidenceUnits:rows.map(evidence)}]}};
test('bounded source paths reach a non-keyword note without asserting chemical experiment relationships',()=>{
 const graph=buildLiteratureSourceGraph([card],rows),result=traverseLiteratureSourceGraph(graph,{queryText:'benzoic acid',maxSeeds:1,maxHops:3});
 assert.ok(result.sourceIds.includes('B'));assert.equal(result.paths.find(p=>p.id==='chunk:B').hops,3);assert.ok(!rows[1].retrieval_text.includes('benzoic'));assert.ok(graph.edges.every(e=>['mentioned-in','has-source'].includes(e.relationship)));assert.equal(graph.nodes.find(n=>n.kind==='candidate-entry').properties.scientificValidation,'not-performed');
 const noEntry=buildLiteratureSourceGraph([{...card,observations:{experiments:[]}}],rows);assert.ok(!traverseLiteratureSourceGraph(noEntry,{queryText:'benzoic acid',maxSeeds:1}).sourceIds.includes('B'));
 assert.equal(buildLiteratureSourceGraph([{...card,excerpts:[...card.excerpts].reverse()}],[...rows].reverse()).hash,graph.hash);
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
test('evaluation adapter keeps project/document scope, skips empty reads and rejects concurrent review changes',async()=>{
 await assert.rejects(retrieveLiteratureGraphChunks('P',{queryText:''},{rows:()=>assert.fail('Invalid query must not read sources')}),/Invalid literature graph query/);
 let reads=0;const result=await retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D']},{rows:async()=>rows,cards:async(p,ids)=>{reads++;assert.deepEqual(ids,['D']);return {cards:[card]};}});assert.equal(reads,2);assert.equal(result.trace.defaultRetrievalEnabled,false);assert.ok(result.rows.every(r=>r.document_id==='D'));
 const empty=await retrieveLiteratureGraphChunks('P',{queryText:'acid',documentIds:[]},{rows:async()=>rows,cards:()=>assert.fail('Empty scope must not become all papers')});assert.equal(empty.rows.length,0);
 reads=0;await assert.rejects(retrieveLiteratureGraphChunks('P',{queryText:'benzoic acid',documentIds:['D']},{rows:async()=>rows,cards:async()=>({cards:[{...card,observations:{experiments:[{...card.observations.experiments[0],reviewVersion:++reads}]}}]})}),{code:'PAPER_SOURCE_CHANGED'});
});
