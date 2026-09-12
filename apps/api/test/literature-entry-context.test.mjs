import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLiteratureSourceGraph} from '../src/services/literature-graph-policy.mjs';
import {linkedEntryContextRows,augmentEntryContext,checkEntryContextBindings} from '../src/services/literature-entry-context.mjs';
import {assembleEvidenceSources,modelEvidenceSource,evidenceSourceTokenSize} from '../src/services/evidence-context-policy.mjs';
import {tokenSize} from '../src/services/literature-analysis-policy.mjs';
import {readResearchSources} from '../src/services/research-source-action.mjs';
import {boundChatContext} from '../src/services/research-chat-service.mjs';
const row=(id,text,ordinal)=>({id,document_id:'D',chunk_set_id:'S',extraction_id:'X',title:'Fixture',eligible:true,kind:'paragraph',ordinal,section_path:['Results'],retrieval_text:text,source_objects:{locators:[{pageNumber:1}]}});
const rows=[row('A','Benzoic acid was studied in the reaction series.',1),row('B','Freshly dried solvent was used only for the marked entry.',9),row('C','However, benzoic acid conversion decreased in a separate control.',2)];
const ev=r=>({documentId:'D',setId:'S',extractionId:'X',chunkId:r.id,quote:r.retrieval_text,startUtf16:0,endUtf16:r.retrieval_text.length,pages:[1]});
const entry={id:'E',status:'active',binding:'same-table-row',origin:'unclear',reviewStatus:'unreviewed',reviewVersion:0,sourceFingerprint:'F',fields:[{source:{blockId:'T',row:8}}],evidence:ev(rows[0]),evidenceUnits:[ev(rows[0]),ev(rows[1])]};
const card={documentId:'D',setId:'S',extractionId:'X',excerpts:rows.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[entry]}};
test('anchored context keeps exact entry scope and adds notes without replacing prior evidence',()=>{
 const graph=buildLiteratureSourceGraph([card],rows),linked=linkedEntryContextRows(graph,[rows[0]],rows),baseline=assembleEvidenceSources([rows[0],rows[2]],5500,[],{terms:['benzoic acid'],contextRows:rows,maxUnits:3});
 assert.equal(linked.rows.length,1);assert.equal(linked.rows[0].graphQuote,rows[1].retrieval_text);
 const enriched=augmentEntryContext(baseline,linked);assert.equal(enriched.diagnostics.entryContext.included,1);assert.deepEqual(enriched.sources[0].evidenceUnits.slice(0,2),baseline.sources[0].evidenceUnits);assert.equal(enriched.sources.length,baseline.sources.length);
 const unit=enriched.sources[0].evidenceUnits.at(-1);assert.deepEqual(unit.graphContext.bindings[0].rowScopes,[{blockId:'T',rowIndex:8}]);assert.equal(unit.text,rows[1].retrieval_text);checkEntryContextBindings(graph,enriched.sources);
 const tampered=structuredClone(enriched.sources);tampered[0].evidenceUnits.at(-1).graphContext.bindings[0].rowScopes[0].rowIndex=9;assert.throws(()=>checkEntryContextBindings(graph,tampered),/changed/);
 const revised=buildLiteratureSourceGraph([{...card,observations:{experiments:[{...entry,reviewVersion:1}]}}],rows);assert.throws(()=>checkEntryContextBindings(revised,enriched.sources),/changed/);
 const retracted=buildLiteratureSourceGraph([{...card,observations:{experiments:[{...entry,status:'retracted'}]}}],rows);assert.equal(linkedEntryContextRows(retracted,[rows[0]],rows).rows.length,0);
});
test('exhausted context budgets preserve existing source selection and disclose omitted linked notes',()=>{
 const graph=buildLiteratureSourceGraph([card],rows),linked=linkedEntryContextRows(graph,[rows[0]],rows),baseline=assembleEvidenceSources([rows[0]],5500,[],{contextRows:[rows[0]],maxUnits:3});
 const limited=augmentEntryContext(baseline,linked,{maxTokens:baseline.diagnostics.selectedSourceTokens});assert.deepEqual(limited.sources,baseline.sources);assert.equal(limited.diagnostics.entryContext.omitted,1);
});
test('large tables are counted once and linked notes can use a separate bounded group for the same paper',()=>{
 const table={...rows[0],kind:'table',retrieval_text:'A 1 B 2 C 3\n'.repeat(120)},input=[table,rows[1]],tableCard={...card,excerpts:input.map(r=>({chunkId:r.id,text:r.retrieval_text})),observations:{experiments:[{...entry,evidence:ev(table),evidenceUnits:[ev(table),ev(rows[1])]}]}},graph=buildLiteratureSourceGraph([tableCard],input);
 const baseline=assembleEvidenceSources([table],5500,[],{contextRows:input,maxUnits:3});assert.equal(baseline.sources.length,1);assert.ok(tokenSize(baseline.sources[0])>1400);assert.ok(evidenceSourceTokenSize(baseline.sources[0])<=1400);assert.equal(modelEvidenceSource(baseline.sources[0]).evidenceUnits[0].text,undefined);assert.equal(baseline.sources[0].evidenceUnits[0].text,table.retrieval_text);
 const model=boundChatContext({sources:baseline.sources}).sources[0];assert.equal(model.text,table.retrieval_text);assert.equal(model.evidenceUnits[0].textReference,'source.text');assert.equal(model.evidenceUnits[0].text,undefined);
 const enriched=augmentEntryContext(baseline,linkedEntryContextRows(graph,[table],input));assert.equal(enriched.sources.length,2);assert.deepEqual(enriched.sources[0],baseline.sources[0]);assert.equal(new Set(enriched.sources.map(s=>s.documentId)).size,1);assert.equal(enriched.sources[1].contextOfChunkId,table.id);assert.ok(enriched.diagnostics.selectedSourceTokens<=5500);checkEntryContextBindings(graph,enriched.sources);
});
test('automatic source reading carries linked notes and rejects changed entry bindings',async()=>{
 const graph=buildLiteratureSourceGraph([card],rows),input={version:'local-source-reading-v1',projectId:'P',stageQuestion:'benzoic acid',questions:[{id:'Q',text:'benzoic acid'}],sourceContextHash:'CTX',sources:[{sourceId:'L',documentId:'D',setId:'S',quote:rows[0].retrieval_text}],omittedSources:0};
 const result=await readResearchSources(input,{retrieve:async()=>({rows:[rows[0]],contextRows:rows}),entryContext:async(p,anchors,contextRows)=>linkedEntryContextRows(graph,anchors,contextRows),verify:async(p,s)=>checkEntryContextBindings(graph,s)});
 assert.equal(result.entryContext.included,1);assert.equal(result.formalRecordsWritten,false);assert.ok(result.sources[0].evidenceUnits.some(u=>u.graphContext));
 await assert.rejects(readResearchSources(input,{retrieve:async()=>({rows:[rows[0]],contextRows:rows}),entryContext:async()=>{throw Object.assign(new Error('Source changed'),{code:'PAPER_SOURCE_CHANGED'});}}),{code:'PAPER_SOURCE_CHANGED'});
});
