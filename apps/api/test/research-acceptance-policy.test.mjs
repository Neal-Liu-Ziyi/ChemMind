import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateResearchAcceptance} from '../src/services/research-acceptance-policy.mjs';
const base={briefApproved:true,sourceIsolation:true,actualChannels:true,restartRecovery:true,hypothesesReviewed:true,experimentApproved:true,externalResult:true,resultAnalysis:true,planUpdated:true};
test('acceptance gate distinguishes technical readiness from researcher scientific review',()=>{let r=evaluateResearchAcceptance(base);assert.equal(r.status,'awaiting-researcher-review');assert.equal(r.technicalReady,true);assert.ok(r.missing.includes('研究人员已审阅完整证据—行动—结果链'));r=evaluateResearchAcceptance({...base,researcherReviewed:true});assert.equal(r.status,'passed');assert.equal(r.scientificValidation,'not-established-by-checklist');});
test('missing external result cannot be masked by polished software artifacts',()=>{const r=evaluateResearchAcceptance({...base,externalResult:false,researcherReviewed:true});assert.equal(r.status,'incomplete');assert.equal(r.technicalReady,false);assert.ok(r.missing.includes('存在研究人员外部执行并提交的结果'));});
