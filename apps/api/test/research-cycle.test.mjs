import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCycleLimits,cycleJobUsage,researchCycleControlHash} from '../src/services/research-cycle-policy.mjs';
test('cycle limits and accounting retain unknown usage without claiming zero cost',()=>{
 assert.equal(validateCycleLimits({}).maxRounds,3);for(const limits of [{maxRounds:7},{totalTokens:200001},{modelCalls:25},{maxMinutes:31},{maxRounds:1.2}])assert.throws(()=>validateCycleLimits(limits));
 assert.deepEqual(cycleJobUsage({attempts:0,budget:{totalTokens:10000,modelCalls:4}}),{tokens:0,calls:0,basis:'not-started'});
 assert.deepEqual(cycleJobUsage({state:'failed',attempts:1,budget:{totalTokens:10000,modelCalls:4}}),{tokens:10000,calls:4,basis:'conservative-reservation'});
 assert.deepEqual(cycleJobUsage({state:'completed',result:{budgetUsage:{tokens:1200,chargedTokens:900},modelCalls:[{}]}}),{tokens:900,calls:1,basis:'reported'});
});
test('cycle control bindings change for research corrections but not completed local action prose',()=>{
 const p={state:{stageQuestion:'Question',nextAction:{kind:'wait'}},automation:{overrides:['nextAction']},context:{brief:{fields:{question:{value:'Question'}}},sourceOptions:[]}};
 assert.notEqual(researchCycleControlHash(p),researchCycleControlHash({...p,state:{...p.state,nextAction:{kind:'stop'}}}));
 assert.equal(researchCycleControlHash(p),researchCycleControlHash({...p,context:{...p.context,actionResults:[{result:{summary:'Local work completed'}}]}}));
 assert.notEqual(researchCycleControlHash(p),researchCycleControlHash({...p,context:{...p.context,sourceOptions:[{id:'result:R:v2',version:2}]}}));
});
