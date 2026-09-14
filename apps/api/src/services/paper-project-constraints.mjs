import {getProtectedProjectMemory} from '../repositories/research-project-memory-repository.mjs';
const changed=()=>Object.assign(new Error('项目目标或约束已变化，请重试后按当前记忆重新分析文献。'),{code:'PROJECT_MEMORY_CHANGED'});
export async function paperProjectConstraints(job,deps,budget){
 const read=deps.getProjectConstraints||(job.leaseToken?()=>getProtectedProjectMemory(job.projectId):null);
 if(!read)return {context:{projectMemory:[],projectMemoryInstructions:'No saved project-memory requirements were supplied.'},binding:null,verify:async()=>{}};
 const current=await read(job.projectId),previous=budget.snapshot.observations?.['paper-project-constraints:0']?.value;
 if(!previous&&Object.keys(budget.snapshot.calls||{}).length&&!budget.snapshot.projectConstraintBinding&&current.binding.count)throw changed();
 if(budget.snapshot.projectConstraintBinding&&budget.snapshot.projectConstraintBinding.hash!==current.binding.hash)throw changed();
 const saved=await budget.memo('paper-project-constraints',async()=>current);
 if(saved.binding.hash!==current.binding.hash)throw changed();
 budget.snapshot.projectConstraintBinding=saved.binding;
 return {binding:saved.binding,context:{projectMemory:saved.items,projectMemoryInstructions:'These are current saved project goals and constraints, retained verbatim with their evidence types. Apply current user corrections first. Use them for project recommendations and applicability discussions. They are not literature evidence and must not alter quoted paper facts, required chemical identities or the existence of contrary studies. A paper outside the project constraints can still be relevant contrary or analogous evidence. Do not turn unasked project preferences into document exclusions; document selection is controlled separately by paperScope. Preserve unknowns and do not infer that a proposed or simulated condition was executed.'},verify:async()=>{const fresh=await read(job.projectId);if(fresh.binding.hash!==saved.binding.hash)throw changed();}};
}
