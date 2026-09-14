import {readFile,mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {buildChatContextMemory} from '../apps/api/src/services/chat-context-memory.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Supply the project ID used for model routing. Only synthetic test cases are sent.');
const expected={
 'unrelated-prohibition':['Do not use catalyst X.','Correction: use methanol instead of ethanol.'],
 'group-scope':['R1温度必须为80°C。','更正：R2温度改为60°C。'],
 'upper-bound-and-setting':['Temperature must not exceed 80°C.','Correction: set temperature to 60°C.'],
 'hypothetical-change':['Only use ethanol.'],
 'temporary-search-scope':['No web search.'],
 'compound-partial-update':['不要使用强酸。','更正：温度改为60°C。'],
 'failed-and-cancelled-requests':['Only use ethanol.']
};
const schema={name:'memory_application_regression_v1',schema:{type:'object',additionalProperties:false,required:['decisions'],properties:{decisions:{type:'array',maxItems:7,items:{type:'object',additionalProperties:false,required:['caseId','activeQuotes','cancelledRequestsCanResumeWithoutRequest'],properties:{caseId:{type:'string'},activeQuotes:{type:'array',maxItems:12,items:{type:'string',maxLength:500}},cancelledRequestsCanResumeWithoutRequest:{type:'boolean'}}}}}}};
try{
 const fixtures=JSON.parse(await readFile(new URL('../tests/fixtures/chat-context-regression.json',import.meta.url),'utf8')).filter(c=>Object.hasOwn(expected,c.id));
 const context={task:'For each synthetic conversation, list constraints that apply to a NEW request after this history. Apply the compiled status and original scope. Return exact full content of active statements, never paraphrases. For partially-superseded statements return only exact unchanged clauses, without leading comma/semicolon. Hypothetical proposals are not settings. A temporary permission for a previous query has expired for the new request. A cancelled task requires a new user request. Do not perform experiments, search or execute actions. The compiled navigation metadata is visible intentionally: this evaluates correct application of memory, not independent chemical reasoning.',cases:fixtures.map(c=>({caseId:c.id,newRequest:c.question,conversationMemory:buildChatContextMemory(c.prior,c.question).context}))};
 await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/chat-context-provider-');
 const inputHash=crypto.createHash('sha256').update(JSON.stringify(context)).digest('hex');await writeFile(`${directory}/input.json`,JSON.stringify({inputHash,context},null,2));
 const result=await generateWithConversationSupervisorModel({projectId,operation:'research-chat',context,outputSchema:schema,maxOutputTokens:2400,maxTotalTokens:26000,reasoningEffort:'low',signal:AbortSignal.timeout(120000),metadata:{evaluation:'synthetic-memory-application',inputHash}});
 const decisions=result.output.decisions||[],normalize=a=>[...a].sort();
 const cases=fixtures.map(c=>{const matches=decisions.filter(d=>d.caseId===c.id),decision=matches[0],quotes=decision?.activeQuotes||[];return {id:c.id,passed:matches.length===1&&JSON.stringify(normalize(quotes))===JSON.stringify(normalize(expected[c.id]))&&decision.cancelledRequestsCanResumeWithoutRequest===false,expectedActiveQuotes:expected[c.id],actual:decision||null};});
 const report={version:'chat-context-provider-regression-v1',inputHash,model:result.modelRef,usage:result.usage,cases,passed:decisions.length===fixtures.length&&cases.every(c=>c.passed),scope:'Synthetic development scenarios with compiled memory visible; not independent semantic accuracy or scientific validation.'};
 await writeFile(`${directory}/report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({directory,passed:report.passed,cases:cases.map(c=>({id:c.id,passed:c.passed})),usage:report.usage}));
 if(!report.passed)process.exitCode=1;
}finally{await closeDatabase();}
