import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSchemeReactants} from '../src/services/scheme-structure-resolution.mjs';

const broken='N=[N+]=[N-]S(=O)(=O)c1ccccc1',valid='[N-]=[N+]=NS(=O)(=O)c1ccccc1';
test('standalone recommendations inherit only a unique earlier same-session fixed background',async()=>{
 const fixed=[{name:'苯磺酰叠氮',canonicalSmiles:valid},{name:'苯乙烯',canonicalSmiles:'C=Cc1ccccc1'}];
 const donor={id:'D',reactants:[...fixed,{name:'甲醇',canonicalSmiles:'CO'}],scoringTarget:{fixedReactants:fixed},origins:[{sessionId:'S',sequence:1}]};
 const single={id:'A',reactants:[{name:'苯胺',canonicalSmiles:'Nc1ccccc1'}],scoringTarget:{basis:'sole-proposed-substrate',fixedReactants:[],reactantIndex:0},origins:[{sessionId:'S',sequence:2}]};
 const result=await resolveSchemeReactants([donor,single]);assert.equal(result[1].reactants.length,3);assert.deepEqual(result[1].backgroundResolution.donorIds,['D']);assert.equal(result[1].scoringTarget.reactantIndex,2);assert.equal(single.reactants.length,1);
 for(const other of [{...donor,origins:[{sessionId:'T',sequence:1}]},{...donor,origins:[{sessionId:'S',sequence:3}]}]){const r=await resolveSchemeReactants([other,single]);assert.equal(r[1].reactants.length,1);assert.ok(r[1].backgroundMissing);}
 const another={...donor,id:'D2',scoringTarget:{fixedReactants:[{name:'其他烯烃',canonicalSmiles:'C=CC'}]}};
 const ambiguous=await resolveSchemeReactants([donor,another,single]);assert.ok(ambiguous[2].backgroundMissing);
});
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
