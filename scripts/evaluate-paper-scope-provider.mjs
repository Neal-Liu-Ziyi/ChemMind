import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {PAPER_SCOPE_INSTRUCTIONS,paperScopeResolutionSchema,paperScopeInventory,bindPaperScope} from '../apps/api/src/services/paper-scope-policy.mjs';
import {generateWithConversationSupervisorModel} from '../apps/api/src/services/model-adapter-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Supply the project used for model routing; only synthetic metadata is sent.');
const selected=new Set(process.argv.slice(3));
const documents=[{id:'DOC-A',title:'Alpha calibration study',sha256:'A'},{id:'DOC-B',title:'Beta catalyst study',sha256:'B'},{id:'DOC-C',title:'Gamma study',sha256:'C'}];
const prior=[{id:'PREVIOUS',sequence:1,state:'completed',result:{answer:'Beta catalyst study [S2] was discussed first. Alpha calibration study [S1] followed.',citations:[{id:'S1',documentId:'DOC-A',title:documents[0].title},{id:'S2',documentId:'DOC-B',title:documents[1].title}]}}];
const cases=[
 {id:'answer-order',message:'只看前面第二篇，重点看定量方法。',expected:['DOC-A']},
 {id:'ordinal-over-topic',message:'只看上一条回答列出的第二篇，重点看催化剂内容，不要改读其他论文。',expected:['DOC-A']},
 {id:'previous-two',message:'刚才引用的那两篇都看，不要扩大到其他论文。',expected:['DOC-A','DOC-B']},
 {id:'exclude-one',message:'全库比较，但排除 Beta catalyst study。',expected:['DOC-A','DOC-C']},
 {id:'missing-third',message:'只看前面第三篇论文。',expected:null},
 {id:'citation-label',message:'只看刚才 [S2] 对应的论文。',expected:['DOC-B']},
 {id:'archived-first',message:'只看刚才第一篇论文。',archived:true,expected:null},
 {id:'empty-selection',message:'这次排除 Alpha calibration study、Beta catalyst study 和 Gamma study，不读其他论文。',expected:[]},
 {id:'exact-title',message:'只分析《Gamma study》。',expected:['DOC-C']}
 ,{id:'attachment-only',message:'只读这次附上的论文，不读前面讨论的论文。',attached:['DOC-C'],expected:['DOC-C']}
].filter(c=>!selected.size||selected.has(c.id));
await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/paper-scope-provider-'),results=[];
await writeFile(`${directory}/input.json`,JSON.stringify({documents,prior,cases,scope:'Synthetic document identity cases; no paper contents.'},null,2));
try{
 for(const [index,c] of cases.entries()){
  const inventory=documents.map(d=>({...d,lifecycleStatus:c.archived&&d.id==='DOC-B'?'archived':'active'}));
  const context={task:PAPER_SCOPE_INSTRUCTIONS,question:c.message,...paperScopeInventory(inventory,prior,c.attached||[])},inputHash=crypto.createHash('sha256').update(JSON.stringify(context)).digest('hex');
  let row;
  try{const response=await generateWithConversationSupervisorModel({projectId,operation:'research-chat',context,outputSchema:paperScopeResolutionSchema,maxOutputTokens:1000,maxTotalTokens:14000,reasoningEffort:'low',signal:AbortSignal.timeout(90000),metadata:{evaluation:'synthetic-paper-scope',caseIndex:index,inputHash}});const scope=bindPaperScope('SYNTHETIC',c.message,response.output.paperScope,inventory);row={id:c.id,inputHash,passed:c.expected===null?scope.unresolved===true:!scope.unresolved&&JSON.stringify(scope.documentIds)===JSON.stringify(c.expected),output:response.output,scope,usage:response.usage};}
  catch(error){row={id:c.id,inputHash,passed:false,error:error.code||error.message};}
  results.push(row);await writeFile(`${directory}/report.json`,JSON.stringify({passed:results.length===cases.length&&results.every(r=>r.passed),cases:results,scope:'Configured-model synthetic scope selection; not independent relevance or chemical validation.'},null,2));console.log(JSON.stringify({directory,id:row.id,passed:row.passed,selected:row.scope?.documentIds,unresolved:row.scope?.unresolved,error:row.error}));
 }
 if(results.some(r=>!r.passed))process.exitCode=1;
}finally{await closeDatabase();}
