import test from 'node:test';
import assert from 'node:assert/strict';
import {roleEntryCandidates,createRoleEntryBinding,roleEntryBindingCurrent} from '../src/services/semantic-role-entry-policy.mjs';
const text='Ethanol was not used as a solvent. The isolated yield was 75%.',split=text.indexOf('The isolated');
const rows=[{id:'C',document_id:'D',chunk_set_id:'S',retrieval_text:text,source_objects:{locators:[{pageNumber:2}]}}];
const source=(start,end)=>({documentId:'D',setId:'S',chunkId:'C',startUtf16:start,endUtf16:end,quote:text.slice(start,end),pages:[2]});
const role={id:'R',draftId:'B',reviewStatus:'reviewed-source-interpretation',review:{id:'RV',version:1},subjectText:'Ethanol',statedRole:'solvent',usageContext:'reaction',assertion:'negated',origin:'this-study',evidence:{...source(0,split-1),subjectStartUtf16:0,subjectEndUtf16:7}};
const entry={id:'E',status:'active',sourceFingerprint:'FP',reviewVersion:2,reviewStatus:'researcher-adjusted',origin:'this-study',binding:'same-statement',fields:[{id:'Y',role:'isolated-yield',raw:'75%'}],evidence:source(split,text.length)};
const card={documentId:'D',setId:'S',observations:{experiments:[entry]}};
const input={role,card,rows};
const bind=()=>createRoleEntryBinding({...input,entryId:'E',expectedEntryHash:roleEntryCandidates(input)[0].entryHash,confirmed:true});
test('explicit source-entry association preserves negation, separate source quotes and unresolved identity',()=>{
 const candidates=roleEntryCandidates(input);assert.equal(candidates.length,1);
 assert.throws(()=>createRoleEntryBinding({...input,entryId:'E',expectedEntryHash:candidates[0].entryHash,confirmed:false}),/确认/);
 const b=bind();assert.equal(b.role.assertion,'negated');assert.equal(b.identityStatus,'unresolved');assert.equal(b.formalExperiment,false);assert.equal(b.scientificValidation,'not-performed');assert.notEqual(b.role.evidence.quote,b.entry.evidence[0].quote);assert.equal(roleEntryBindingCurrent(b,input),true);
});
test('review, entry and source changes invalidate an association without rewriting its historical snapshot',()=>{
 const b=bind();
 for(const changed of [
  {...input,role:{...role,review:{id:'RV2',version:2}}},
  {...input,role:{...role,assertion:'affirmed'}},
  {...input,card:{...card,observations:{experiments:[{...entry,reviewVersion:3}]}}},
  {...input,card:{...card,observations:{experiments:[{...entry,status:'retracted'}]}}},
  {...input,rows:[{...rows[0],retrieval_text:text.replace('75%','95%')}]},
  {...input,rows:[{...rows[0],document_id:'OTHER'}]},
  {...input,card:{...card,setId:'NEW'}}
 ])assert.equal(roleEntryBindingCurrent(b,changed),false);
 assert.equal(b.entry.fields[0].raw,'75%');assert.equal(b.role.assertion,'negated');
 assert.equal(roleEntryBindingCurrent({...b,relationship:'confirmed-reaction'},input),false);
});
test('unreviewed, wrong-page and ambiguous entries cannot be offered for assignment',()=>{
 assert.deepEqual(roleEntryCandidates({...input,role:{...role,reviewStatus:'unreviewed'}}),[]);
 for(const changed of [{...entry,bindingConflict:true},{...entry,evidence:{...entry.evidence,pages:[9]}},{...entry,evidence:{...entry.evidence,setId:'OTHER'}}])assert.deepEqual(roleEntryCandidates({...input,card:{...card,observations:{experiments:[changed]}}}),[]);
 assert.throws(()=>createRoleEntryBinding({...input,entryId:'E',expectedEntryHash:'stale',confirmed:true}),/版本/);
});
test('binding snapshots do not share mutable field or source objects with the current entry',()=>{
 const isolated=structuredClone(input),candidate=roleEntryCandidates(isolated)[0],binding=createRoleEntryBinding({...isolated,entryId:'E',expectedEntryHash:candidate.entryHash,confirmed:true});
 isolated.card.observations.experiments[0].fields[0].raw='99%';isolated.role.evidence.pages[0]=9;
 assert.equal(binding.entry.fields[0].raw,'75%');assert.deepEqual(binding.role.evidence.pages,[2]);assert.equal(roleEntryBindingCurrent(binding,isolated),false);
});
