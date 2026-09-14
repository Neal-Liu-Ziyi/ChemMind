import test from 'node:test';
import assert from 'node:assert/strict';
import {compareMoleculeIdentity} from '@auto-r/chemistry';
import {evaluateMolecularImages,validateMolecularEvaluationSuite,molecularEvaluationMarkdown} from '../src/services/molecular-image-evaluation.mjs';
test('identity evaluation separates stereochemistry without erasing isotope, charge or fragments',async()=>{
 assert.equal((await compareMoleculeIdentity('CCO','OCC')).status,'exact');
 assert.equal((await compareMoleculeIdentity('CCO','')).status,'invalid-prediction');
 for(const [a,b]of[['C[C@H](O)Cl','C[C@@H](O)Cl'],['F/C=C/F','F/C=C\\F'],['C[C@H](O)Cl','CC(O)Cl']]){const r=await compareMoleculeIdentity(a,b);assert.equal(r.connectivityExact,true);assert.equal(r.status,'stereochemistry-mismatch');}
 for(const [a,b]of[['[13CH3]CO','CCO'],['[NH4+]','N'],['[Na+].[Cl-]','Cl']])assert.equal((await compareMoleculeIdentity(a,b)).status,'structure-mismatch');
 const tautomer=await compareMoleculeIdentity('CC(O)=N','CC(=O)N');assert.equal(tautomer.status,'structure-mismatch');assert.equal(tautomer.standardInchiExact,true,'A normalized identifier must not change strict identity scoring');
});
test('scoring does not leak gold labels and missing/unresolved outputs stay in the denominator',async()=>{
 const smiles=['CCO','C[C@H](O)Cl','CCN','CCCl'],suite={version:'molecular-image-evaluation-v1',split:'development',sourceKind:'synthetic',trainingOverlap:'unknown',cases:smiles.map((referenceSmiles,i)=>({id:`C${i}`,family:i===1?'stereo':'plain',imagePath:`/images/${i}.png`,imageSha256:'a'.repeat(64),referenceSmiles,source:{uri:'synthetic-fixture'}}))};
 const r=await evaluateMolecularImages(suite,{verifyImage:async()=>{},predict:async batch=>{assert.ok(batch.every(c=>Object.keys(c).sort().join(',')==='id,imagePath,imageSha256'));return [{id:'C0',raw:'OCC<sep>'},{id:'C1',raw:'C[C@@H](O)Cl<sep>'},{id:'C2',raw:'*CC<sep><a>0:R1</a>'}];}});
 assert.equal(r.total,4);assert.equal(r.exact,1);assert.equal(r.connectivityExact,2);assert.equal(r.stereoOnlyErrors,1);assert.equal(r.rows[3].status,'missing');assert.equal(r.independentAcceptanceEligible,false);assert.equal(validateMolecularEvaluationSuite({...suite,split:'held-out',sourceKind:'public-benchmark',trainingOverlap:'known-training'}).independentAcceptanceEligible,false);
 assert.ok(molecularEvaluationMarkdown(r).includes('\n\n'));assert.ok(!molecularEvaluationMarkdown(r).includes('\\n'));
 await assert.rejects(evaluateMolecularImages(suite,{backend:{revision:'fixed'},verifyImage:async()=>{},predict:async()=>({backend:{revision:'changed'},predictions:[]})}),/backend changed/);
});
test('rotation agreement measures a filter, not correctness, and whitespace around the marker is harmless',async()=>{
 const gold=['CCO','C[C@H](O)Cl','CCN'],suite={version:'molecular-image-evaluation-v1',split:'held-out',sourceKind:'public-benchmark',trainingOverlap:'unknown',cases:gold.map((referenceSmiles,i)=>({id:`C${i}`,family:'fixture',imagePath:`/images/${i}.png`,imageSha256:'a'.repeat(64),referenceSmiles,source:{uri:'test:external-labels'}}))};
 const r=await evaluateMolecularImages(suite,{orientationCheck:true,verifyImage:async()=>{},predict:async batch=>{assert.ok(batch.every(c=>!('referenceSmiles' in c)));return [{id:'C0',raw:' OCC<sep> \n',alternateRaw:'CCO<sep>'},{id:'C1',raw:'C[C@@H](O)Cl<sep>',alternateRaw:'C[C@@H](O)Cl<sep>'},{id:'C2',raw:'CCN<sep>',alternateRaw:'CCO<sep>'}];}});
 assert.equal(r.exact,2);assert.deepEqual(r.orientationGate,{accepted:2,exactAccepted:1,incorrectAccepted:1,notAccepted:1,correctNotAccepted:1});assert.equal(r.independentAcceptanceEligible,false);
 assert.match(molecularEvaluationMarkdown(r),/不能独立验证图片身份/);
 await assert.rejects(evaluateMolecularImages(suite,{orientationCheck:true,verifyImage:async()=>{},predict:async()=>[{id:'C0',raw:'CCO'}]}),/Missing orientation/);
});
