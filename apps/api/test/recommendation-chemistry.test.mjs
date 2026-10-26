import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendationCompoundSummary,compoundSummaryCsv} from '../src/services/recommendation-chemistry.mjs';
const runFor=smiles=>({input:{candidates:[]},result:{portfolio:{selectedIds:smiles.map((_,i)=>String(i))},assessments:smiles.map((s,i)=>({candidateId:String(i),name:`compound ${i}`,canonicalSmiles:s}))}});
test('chemical classes distinguish acids, alcohols, phenols, amines, amides and sulfonyl azides',async()=>{
 const summary=await recommendationCompoundSummary(runFor(['CC(=O)O','CCO','Oc1ccccc1','CCN','CC(=O)N','O=S(=O)(N=[N+]=[N-])c1ccccc1','CC(=O)[O-].[Na+]','C[NH3+]','CC(=O)OC','CS(=O)(=O)N','CC#N']));
 assert.deepEqual(summary.compounds.map(c=>c.tags.map(t=>t.id)),[['acids'],['alcohols'],['phenols'],['amines'],['amides'],['sulfonyl-azides'],['acids'],['amines'],['esters'],['sulfonamides'],['nitriles']]);
});
test('selected compound summary deduplicates structures, preserves multigroup tags and unknowns',async()=>{
 const run=runFor(['CCO','OCC','NCC(=O)O','bad SMILES','', 'C[C@H](O)C(=O)O','C[C@@H](O)C(=O)O']);
 run.result.assessments.push({candidateId:'not-selected',canonicalSmiles:'CCN',name:'not included'});
 const before=JSON.stringify(run),summary=await recommendationCompoundSummary(run);
 assert.equal(summary.selectedRecordCount,7);assert.equal(summary.uniqueCompoundCount,6);assert.deepEqual(summary.compounds[0].references,['C1','C2']);assert.deepEqual(summary.compounds[1].tags.map(t=>t.id),['acids','amines']);assert.equal(summary.compounds[1].group.id,'multifunctional');assert.equal(summary.groups.find(g=>g.id==='unknown').count,2);assert.equal(summary.groups.reduce((n,g)=>n+g.count,0),6);assert.equal(JSON.stringify(run),before);
 assert.match(compoundSummaryCsv(summary),/羧酸／羧酸盐 \/ 胺／铵盐/);assert.match(compoundSummaryCsv(summary),/C1 \/ C2/);
});
