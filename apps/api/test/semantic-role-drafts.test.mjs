import test from 'node:test';
import assert from 'node:assert/strict';
import {semanticRoleContext,prepareSemanticRoleDrafts} from '../src/services/semantic-role-drafts.mjs';
const source={id:'S',documentId:'D',setId:'SET',chunkId:'C',pages:[2],text:'We recorded NMR spectra in deuterated methanol.'};
const draft={sourceId:'S',subject:'deuterated methanol',quote:source.text,role:'solvent',usageContext:'analytical',assertion:'affirmed',origin:'this-study',basis:'contextual-inference',explanation:'The quoted passage describes the NMR medium.'};
test('a generated section heading cannot supply the original chemical subject',()=>{
 const heading='Ethanol',body='It was used as solvent.',text=`${heading}\n\n${body}`,input={...source,text,section_path:[heading],segments:[{role:'section-context',startUtf16:0,endUtf16:heading.length},{startUtf16:heading.length+2,endUtf16:text.length,member:{exactText:body,locators:[{pageNumber:2}]}}]};
 const result=prepareSemanticRoleDrafts([input],{drafts:[{...draft,subject:heading,quote:text}]});assert.equal(result.drafts.length,0);assert.equal(result.rejected[0].reason,'subject-not-original-text');
});
test('model role proposals retain exact source bounds and uncertainty without assigning a verified experiment',()=>{
 const context=semanticRoleContext([{...source,expected:['not model input']}]);assert.equal(JSON.stringify(context).includes('not model input'),false);
 const result=prepareSemanticRoleDrafts([source],{drafts:[draft]});assert.equal(result.rejected.length,0);assert.equal(result.formalRecordsWritten,false);const role=result.drafts[0];assert.equal(role.identityStatus,'unresolved');assert.equal(role.reviewStatus,'unreviewed');assert.equal(role.usageContext,'analytical');assert.equal(role.assertion,'affirmed');assert.equal(source.text.slice(role.evidence.subjectStartUtf16,role.evidence.subjectEndUtf16),'deuterated methanol');
});
test('role validation rejects unknown sources, invented quotations, clipped isotope identities and result fields',()=>{
 const result=prepareSemanticRoleDrafts([source],{drafts:[{...draft,sourceId:'OTHER'},{...draft,quote:'Methanol gave 95% yield.'},{...draft,subject:'methanol'},{...draft,approved:true},draft,draft]});
 assert.equal(result.drafts.length,1);assert.deepEqual(result.rejected.map(r=>r.reason),['unknown-source','ambiguous-or-missing-quote','subject-identity-truncated','invalid-fields','duplicate-draft']);
 assert.throws(()=>semanticRoleContext([source,source]));assert.throws(()=>prepareSemanticRoleDrafts([source],{drafts:[],experimentApproved:true}));
});
test('a complete ethanol mention is not confused with the substring inside methanol',()=>{
 const text='In the reaction, methanol was not used as a solvent; ethanol was used instead.',input={...source,text},role={...draft,subject:'ethanol',quote:text,usageContext:'reaction',origin:'unclear'};
 const result=prepareSemanticRoleDrafts([input],{drafts:[role]});assert.equal(result.rejected.length,0);assert.equal(result.drafts[0].evidence.subjectStartUtf16,text.lastIndexOf('ethanol'));
});
test('role quotes require source coverage for every word, allowing only generated whitespace separators',()=>{
 const first='We used',last='ethanol as solvent.',text=`${first}\n\n${last}`;
 const segment=(start,end,exactText,page)=>({startUtf16:start,endUtf16:end,member:{exactText,locators:[{pageNumber:page}]}});
 const input={...source,text,segments:[segment(0,first.length,first,2),segment(first.length+2,text.length,last,3)]};
 const candidate={...draft,subject:'ethanol',quote:text,usageContext:'reaction'};
 assert.deepEqual(prepareSemanticRoleDrafts([input],{drafts:[candidate]}).drafts[0].evidence.pages,[2,3]);
 for(const altered of [
  {...input,segments:input.segments.slice(1)},
  {...input,segments:input.segments.slice(0,1)},
  {...input,segments:[input.segments[0],segment(first.length+2,text.length,last,null)]},
  {...input,segments:[input.segments[0],segment(first.length+2,text.length,'methanol as solvent.',3)]}
 ])assert.equal(prepareSemanticRoleDrafts([altered],{drafts:[candidate]}).drafts.length,0);
});
