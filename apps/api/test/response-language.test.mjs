import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveResponseLanguage} from '../src/services/response-language.mjs';
import {emptyPaperScopeResult} from '../src/services/paper-scope-policy.mjs';
test('Auto follows the current message while explicit language choices override it',()=>{
 assert.equal(resolveResponseLanguage('auto','Explain the data.'),'en');
 assert.equal(resolveResponseLanguage('auto','解释这些数据。'),'zh');
 assert.equal(resolveResponseLanguage('en','解释这些数据。'),'en');
 assert.equal(resolveResponseLanguage('zh','Explain the data.'),'zh');
 const budget={usedTokens:0,accounting:{},limits:{}};
 assert.match(emptyPaperScopeResult({language:'auto',message:'Review selected papers'},budget,null).answer,/selected document scope is empty/);
 assert.match(emptyPaperScopeResult({language:'auto',message:'检查选中的论文'},budget,null).answer,/文献范围为空/);
});
