import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSchemeReactants} from '../src/services/scheme-structure-resolution.mjs';

const broken='N=[N+]=[N-]S(=O)(=O)c1ccccc1',valid='[N-]=[N+]=NS(=O)(=O)c1ccccc1';
test('repairs the actual four selected reactions using the validated fixed reactant, preserving originals',async()=>{
 const targets=[['甲醇','CO'],['苯硫酚','Sc1ccccc1'],['苯胺','Nc1ccccc1'],['水','O']];
 const input=targets.map(([name,smiles],i)=>({id:`C${i}`,name,canonicalSmiles:smiles,reactants:[{name:i===3?'苯磺酰叠氮，假定模型底物':'苯磺酰叠氮（假定模型底物）',smiles:broken,status:'invalid',canonicalSmiles:null},{name:'苯乙烯',canonicalSmiles:'C=Cc1ccccc1'},{name,canonicalSmiles:smiles}],scoringTarget:{reactantIndex:2}}));
 input.push({id:'donor',reactants:[{name:'苯磺酰叠氮',canonicalSmiles:valid}]});
 const result=await resolveSchemeReactants(input);
 for(const candidate of result.slice(0,4)){
  assert.equal(candidate.reactants[0].canonicalSmiles,valid);
  assert.equal(candidate.structureRepairs[0].originalSmiles,broken);
  assert.equal(candidate.structureRepairs[0].donor.candidateId,'donor');
  assert.equal(candidate.scoringTarget.backgroundVerified,true);
 }
 assert.equal(input[0].reactants[0].canonicalSmiles,null);
});
test('ambiguous same names, unspecified classes and positional isomers are not silently substituted',async()=>{
 const input=[{id:'A',reactants:[{name:'same name',canonicalSmiles:'CO'},{name:'磺酰叠氮',canonicalSmiles:valid},{name:'2-甲基苯胺',canonicalSmiles:'Cc1ccccc1N'}]},
 {id:'B',reactants:[{name:'same name',canonicalSmiles:'CCO'}]},
 {id:'C',reactants:[{name:'same name'},{name:'磺酰叠氮'},{name:'3-甲基苯胺'}]}];
 const result=await resolveSchemeReactants(input);assert.ok(result[2].reactants.every(m=>!m.canonicalSmiles));
});
test('valid original SMILES can be recovered without a donor; a different project cannot supply a donor',async()=>{
 const result=await resolveSchemeReactants([{id:'A',reactants:[{name:'甲醇',smiles:'CO'},{name:'苯磺酰叠氮',smiles:broken}]}]);
 assert.equal(result[0].reactants[0].canonicalSmiles,'CO');assert.equal(result[0].structureRepairs[0].method,'validate-original-smiles');assert.ok(!result[0].reactants[1].canonicalSmiles);
});
