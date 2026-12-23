import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReferenceCandidates,reviewReferenceCandidates} from '../src/services/research-automation-references.mjs';
import {prepareSubstrateCandidates} from '../src/services/substrate-exploration-policy.mjs';
import {encodeMolecule} from '@auto-r/chemistry';
import {automationOutcome,automationSettings} from '../src/services/research-automation-policy.mjs';
const references=Array.from({length:14},(_,i)=>({id:`R${i}`,name:`Source ${i}`,smiles:'C'.repeat(i+1)+'O',source:'Researcher supplied table',role:'partner',coReactants:['C=C']}));
const draft=r=>({name:r.name,smiles:r.smiles,rationale:'A proposed assessment',reactionSites:['Alcohol oxygen'],uncertainty:['Untested'],scopeFit:'fits',scopeReason:'Requested reference context',evidence:[],transfer:[]});
test('required structures exceed the top-ten cutoff, preserve identity and provenance, and retain omitted assessments',async()=>{
 const batches=[],saved=[];
 const run=async omit=>reviewReferenceCandidates({references:normalizeReferenceCandidates(references),model:async(k,s,p)=>{batches.push(p.requiredCandidates.length);return {candidates:p.requiredCandidates.filter(r=>r.id!==omit).map(draft),summary:'Reference review',gaps:[]};},schema:{},sources:[],contract:{language:'en',fixedComponents:['C=C']},prepare:prepareSubstrateCandidates,encode:encodeMolecule,save:async p=>saved.push(p.referenceCoverage),run:{id:'A',revision:1}});
 const complete=await run(null);assert.deepEqual(batches,[8,6]);assert.equal(complete.candidates.length,14);assert.equal(complete.referenceCoverage.reviewed,14);assert.equal(automationOutcome('substrates',complete,automationSettings({language:'en'})).status,'completed');
 assert.ok(complete.candidates.every(c=>c.origin==='researcher-reference'&&c.reference.source==='Researcher supplied table'));
 const incomplete=await run('R13');assert.equal(incomplete.candidates.length,14);assert.equal(incomplete.candidates.at(-1).disposition,'reference-pending');assert.equal(automationOutcome('substrates',incomplete,automationSettings({language:'en'})).gate.kind,'reference-shortfall');
});
test('reference lists reject duplicates, missing provenance, and unbounded input',()=>{
 assert.throws(()=>normalizeReferenceCandidates([references[0],references[0]]));
 assert.throws(()=>normalizeReferenceCandidates([{name:'No source',smiles:'CCO'}]));
 assert.throws(()=>normalizeReferenceCandidates(Array(121).fill(references[0])));
 assert.equal(automationSettings({requiredCandidates:Array.from({length:120},(_,i)=>({...references[0],id:`R${i}`}))}).maxCalls,21);
});
