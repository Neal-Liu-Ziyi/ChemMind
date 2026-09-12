import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMolecularPredictions} from '../src/services/molecular-image-policy.mjs';
import {reviewedMolecularCandidates,molecularCandidateHash} from '../src/services/molecular-candidate-review-policy.mjs';
import {findImageStructureLeads,verifyImageStructureLeads} from '../src/services/image-structure-leads.mjs';
test('recognized images remain unreviewed candidates; extensions, wildcards and truncated output never become definite structures',async()=>{
 const result=await validateMolecularPredictions({predictions:[{raw:'CCO<sep>',bbox:[0,0,.5,1],truncated:false,detectorConfidence:.9},{raw:'*c1ccccc1<sep><a>0:R[1]</a>',bbox:[.5,0,1,1],truncated:false},{raw:'CCO',bbox:[0,0,1,1],truncated:true}]});
 assert.equal(result.molecules[0].canonicalSmiles,'CCO');assert.equal(result.molecules[0].reviewStatus,'unreviewed');assert.equal(result.molecules[1].canonicalSmiles,null);assert.equal(result.molecules[1].status,'extended-or-markush-unresolved');assert.equal(result.molecules[2].canonicalSmiles,null);assert.equal(result.formalRecordsWritten,false);assert.equal(result.molecules[0].detectorConfidence,.9);
 await assert.rejects(validateMolecularPredictions({predictions:[{raw:'CCO',bbox:[0,0,2,1]}]}),/crop binding/);
});
test('orientation disagreement or unresolved alternate output cannot masquerade as stable structure recognition',async()=>{
 await assert.rejects(validateMolecularPredictions({predictions:[]},{requireConsistency:true}),/Missing orientation/);
 const base={raw:'C[C@H](O)Cl<sep>',bbox:[0,0,1,1],truncated:false},r=await validateMolecularPredictions({consistencyRequested:true,predictions:[{...base,alternateRaw:'C[C@@H](O)Cl<sep>'},{...base,alternateRaw:'*C<sep><a>0:R1</a>'},{...base,alternateRaw:'C[C@H](O)Cl<sep>'}]});
 assert.equal(r.molecules[0].status,'orientation-unstable');assert.equal(r.molecules[0].consistency,'disagrees');assert.equal(r.molecules[1].consistency,'unresolved');assert.equal(r.molecules[1].status,'orientation-unstable');assert.equal(r.molecules[2].status,'parsed-candidate');assert.equal(r.molecules[2].reviewStatus,'unreviewed');
});
test('candidate correction and exclusion preserve raw prediction and remain explicitly unverified',()=>{
 const row={id:'TASK',chunk_set_id:'SET',asset_hash:'ASSET',profile:'MODEL',result:{molecules:[{raw:'CO<sep>',canonicalSmiles:'CO',bbox:[0,0,1,1],status:'parsed-candidate',reviewStatus:'unreviewed'}]}},hash=molecularCandidateHash(row,0),base={image_task_id:'TASK',candidate_index:0,source_hash:hash};
 const reviews=[{...base,version:1,action:'correct',payload:{canonicalSmiles:'CCO',svg:null},reason:'Correct an omitted carbon.'},{...base,version:2,action:'exclude',payload:{},reason:'Needs closer checking.'}];let c=reviewedMolecularCandidates(row,reviews)[0];assert.equal(c.canonicalSmiles,'CCO');assert.equal(c.originalRaw,'CO<sep>');assert.equal(c.excluded,true);assert.equal(c.reviewStatus,'researcher-corrected-unverified');c=reviewedMolecularCandidates(row,[...reviews,{...base,version:3,action:'restore',payload:{},reason:'Retain as a tentative lead.'}])[0];assert.equal(c.excluded,false);assert.equal(c.canonicalSmiles,'CCO');assert.equal(reviewedMolecularCandidates({...row,asset_hash:'NEW'},reviews)[0].canonicalSmiles,'CO');
});
test('image lead similarity never grants evidence authority and stale feedback rejects a saved match',async()=>{
 const lead={id:'L1',bindingHash:'v1',canonicalSmiles:'CCO',reviewStatus:'unreviewed',authority:'unverified image-derived lead'},read=async()=>[lead];const r=await findImageStructureLeads('P',{type:'smiles',value:'CCO'},{read});assert.equal(r.leads[0].score,1);assert.equal(r.leads[0].reviewStatus,'unreviewed');assert.equal(r.leads[0].morganFingerprint,undefined);assert.equal(r.leads[0].matchType,'candidate-morgan-tanimoto');await assert.rejects(verifyImageStructureLeads('P',r.leads,undefined,async()=>[{...lead,bindingHash:'v2'}]),{code:'PROJECT_IMAGE_LEAD_CHANGED'});
});
