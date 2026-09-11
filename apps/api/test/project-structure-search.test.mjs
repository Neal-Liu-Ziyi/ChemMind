import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeMolecule,getChemistryToolkitInfo} from '@auto-r/chemistry';
import {parseStructureQuery} from '../src/services/structure-query-policy.mjs';
import {searchProjectStructures} from '../src/services/project-structure-search.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {groupChatCitations} from '../src/services/chat-literature-report.mjs';
async function fixtures(){const toolkit=await getChemistryToolkitInfo();return Promise.all([['C1','CCO','product'],['C2','CO','solvent'],['C3','c1ccccc1','reactant']].map(async([id,smiles,role])=>({id,encodingId:`ENC-${id}`,reactionId:`R-${id}`,reactionTitle:'Synthetic recorded reaction',role,name:smiles,...await encodeMolecule(smiles),...toolkit,evidenceId:`E-${id}`,evidenceBasis:'reported',evidenceSummary:'Synthetic source for software testing only.'})));}
test('explicit structure queries retain complete SMARTS alternatives and stereochemical SMILES',()=>{
 assert.deepEqual(parseStructureQuery('查找 SMARTS: [C,N;H1] 的子结构'),{type:'smarts',value:'[C,N;H1]'});assert.deepEqual(parseStructureQuery('SMILES： `N[C@@H](C)C(=O)O`'),{type:'smiles',value:'N[C@@H](C)C(=O)O'});assert.equal(parseStructureQuery('Explain molecular structures'),null);assert.throws(()=>parseStructureQuery('SMILES: CCO SMARTS: C'),{code:'STRUCTURE_QUERY_AMBIGUOUS'});assert.throws(()=>parseStructureQuery('SMILES: CC>>CO'),{code:'STRUCTURE_QUERY_INVALID'});
});
test('local RDKit matching preserves roles, exact identity and source scope without predicting products',async()=>{
 const candidates=await fixtures();let reads=0;const deps={candidates:async r=>{assert.equal(r.projectId,'P');reads++;return candidates;}};
 const r=await searchProjectStructures('P','Find SMILES: CCO',deps);assert.ok(reads===2);assert.equal(r.sources[0].canonicalSmiles,'CCO');assert.equal(r.sources[0].exactCanonicalMatch,true);assert.equal(r.sources[0].role,'product');assert.equal(r.sources[0].score,1);assert.equal(r.sources[0].kind,'project-structure');assert.equal(groupChatCitations(r.sources).summary.papers,0);assert.equal(groupChatCitations(r.sources).summary.structureReferences,r.sources.length);
 const sub=await searchProjectStructures('P','SMARTS: [O;H1]',deps);assert.deepEqual(sub.sources.map(s=>s.componentId),['C1','C2']);assert.ok(sub.sources.every(s=>s.exactCanonicalMatch===false));
 const bad=await searchProjectStructures('P','SMILES: NotASmiles',deps);assert.equal(bad.trace.status,'invalid-query');assert.equal(bad.sources.length,0);
 let versionReads=0;const removed=await searchProjectStructures('P','SMILES: CCO',{candidates:async()=>++versionReads===1?candidates:[]});assert.equal(removed.sources.length,0);assert.equal(versionReads,2);assert.equal(removed.trace.sourcesChanged,true);assert.match(removed.trace.reason,/更新/);
 const wrong=await searchProjectStructures('P','SMILES: CCO',{candidates:async()=>candidates.map(c=>({...c,fingerprintRadius:99}))});assert.equal(wrong.trace.incompatibleEncodings,3);assert.equal(wrong.sources.length,0);
});
test('ordinary chat provides structure hits to its existing model call with no paper search or page counts',async()=>{
 const candidates=await fixtures(),message='Find related project components for SMILES: CCO',job={id:'CHAT',projectId:'P',sessionId:'S',sequence:1,purpose:'question',language:'en',onlineAllowed:false,attachmentIds:[],message};let calls=0;
 const result=await executeChatWorkflow(job,{loadState:async()=>({project:{id:'P',name:'Project'},experimentResults:[]}),getChatState:async()=>({intake:{mode:'started',version:1,fields:{}},jobs:[],files:[],documents:[],legacyMessages:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},structureSearch:{candidates:async()=>candidates},searchLocal:async()=>assert.fail('No paper search'),generate:async({context})=>{calls++;assert.equal(context.projectStructureSources[0].role,'product');assert.match(context.structureInstructions,/not identity/);return {output:{intent:'answer',intentQuote:message,retrievalScope:'none',queries:[],fileIds:[],answer:`The project records ethanol as a product in this entry [${context.projectStructureSources[0].id}].`,researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};}});
 assert.equal(calls,1);assert.equal(result.citations[0].kind,'project-structure');assert.equal(result.statistics.pages,0);assert.ok(result.structureContext.length>0);
});
