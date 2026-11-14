import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelectionLock,assertSelectionConfirmation,assertLockedScreenings} from '../src/services/recommendation-selection-lock.mjs';
const candidate=()=>({id:'methanol',name:'甲醇',recordIds:['saved-1'],reactants:[{name:'苯乙烯',canonicalSmiles:'C=Cc1ccccc1'},{name:'甲醇',canonicalSmiles:'CO'}],scoringTarget:{reactantIndex:1}});
test('saved identity requires explicit confirmation, including its fixed reactants',()=>{
 const candidates=[candidate()],lock=createSelectionLock(candidates);
 assert.throws(()=>assertSelectionConfirmation(lock,candidates),/先核对/);
 assert.doesNotThrow(()=>assertSelectionConfirmation(lock,candidates,lock.hash));
 candidates[0].reactants[0].canonicalSmiles='C=C';
 assert.throws(()=>assertSelectionConfirmation(lock,candidates,lock.hash),/发生变化/);
});
test('missing background cannot be confirmed and filled silently after selection',()=>{
 const c=candidate();c.reactants=c.reactants.slice(1);c.scoringTarget.reactantIndex=0;
 const lock=createSelectionLock([c]);assert.ok(lock.issues.length);
 assert.throws(()=>assertSelectionConfirmation(lock,[c],lock.hash),/固定组分/);
});
test('screenings cannot omit, replace or append substrates to a saved selection',()=>{
 const c=candidate(),lock=createSelectionLock([c]),row={candidateId:c.id,reactants:c.reactants};
 assert.doesNotThrow(()=>assertLockedScreenings(lock,[row],{complete:true}));
 assert.throws(()=>assertLockedScreenings(lock,[],{complete:true}),/遗漏/);
 assert.throws(()=>assertLockedScreenings(lock,[{...row,candidateId:'new'}]),/偏离/);
 assert.throws(()=>assertLockedScreenings(lock,[{...row,reactants:[c.reactants[0],{name:'一氧化碳',canonicalSmiles:'[C-]#[O+]'}]}]),/偏离/);
});
