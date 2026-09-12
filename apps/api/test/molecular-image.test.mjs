import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMolecularPredictions} from '../src/services/molecular-image-policy.mjs';
test('recognized images remain unreviewed candidates; extensions, wildcards and truncated output never become definite structures',async()=>{
 const result=await validateMolecularPredictions({predictions:[{raw:'CCO<sep>',bbox:[0,0,.5,1],truncated:false,detectorConfidence:.9},{raw:'*c1ccccc1<sep><a>0:R[1]</a>',bbox:[.5,0,1,1],truncated:false},{raw:'CCO',bbox:[0,0,1,1],truncated:true}]});
 assert.equal(result.molecules[0].canonicalSmiles,'CCO');assert.equal(result.molecules[0].reviewStatus,'unreviewed');assert.equal(result.molecules[1].canonicalSmiles,null);assert.equal(result.molecules[1].status,'extended-or-markush-unresolved');assert.equal(result.molecules[2].canonicalSmiles,null);assert.equal(result.formalRecordsWritten,false);assert.equal(result.molecules[0].detectorConfidence,.9);
 await assert.rejects(validateMolecularPredictions({predictions:[{raw:'CCO',bbox:[0,0,2,1]}]}),/crop binding/);
});
