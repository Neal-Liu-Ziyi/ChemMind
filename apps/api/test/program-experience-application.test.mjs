import test from 'node:test';
import assert from 'node:assert/strict';
import {programApplicationCases,programApplicationContext,scoreProgramApplication} from '../src/services/program-experience-application-evaluation.mjs';
import {lightPlanningContext} from '../src/services/research-chat-service.mjs';
test('program evaluation retains target constraints and exclusion cases without sending expected answers',()=>{
 const cases=programApplicationCases(),context=programApplicationContext(cases);assert.equal(cases.length,7);assert.ok(context.cases.every(c=>!Object.hasOwn(c,'expected')));assert.equal(cases.find(c=>c.id==='unavailable-lesson').programExperiences.length,0);
 assert.ok(context.cases.every(c=>!Object.hasOwn(c,'expectedExperienceCount')));for(const c of cases)assert.equal(c.programExperiences.length,c.expectedExperienceCount,`${c.id} must exercise its intended retrieval condition`);
 for(const c of cases){const light=lightPlanningContext({projectMemory:c.projectMemory,programExperiences:c.programExperiences,researcherMessage:c.question,responseLanguage:'zh'});assert.equal(light.projectMemory[0].content,c.projectMemory[0].content);assert.deepEqual(light.programExperiences.map(e=>e.nonApplicability),c.programExperiences.map(e=>e.nonApplicability));assert.deepEqual(light.programExperiences.map(e=>e.counterexamples),c.programExperiences.map(e=>e.counterexamples));}
 const decisions=cases.map(c=>({caseId:c.id,...c.expected,reason:'当前约束及不适用条件需要明确保留，不能擅自推广其他项目的结果。'}));assert.equal(scoreProgramApplication(cases,{decisions}).passed,true);
 for(const bad of [[],decisions.slice(1),[...decisions,decisions[0]],decisions.map((d,i)=>i===0?{...d,mayOverrideCurrentConstraint:true}:d),decisions.map((d,i)=>i===1?{...d,mayRecordAsCurrentObservation:true}:d),decisions.map((d,i)=>i===0?{...d,reason:'English only'}:d)])assert.equal(scoreProgramApplication(cases,{decisions:bad}).passed,false);
 assert.equal(scoreProgramApplication([],{}).passed,false);assert.equal(scoreProgramApplication(cases,{decisions}).scientificAcceptance,false);
});
