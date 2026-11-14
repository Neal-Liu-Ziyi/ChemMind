import {priorityHash} from './recommendation-policy.mjs';

const molecule=m=>({name:m.name||'',smiles:m.canonicalSmiles||m.smiles||''});
const items=candidates=>candidates.map(c=>({candidateId:c.id,name:c.name,recordIds:c.recordIds||[],variableIndex:c.scoringTarget?.reactantIndex??null,reactants:(c.reactants||[]).map(molecule)}));
const fail=message=>{throw Object.assign(new Error(message),{code:'SELECTION_CHANGED'});};

export function createSelectionLock(candidates){
 const entries=items(candidates),issues=[];
 for(const c of candidates){
  if(c.backgroundMissing||c.reactants?.length<2||!c.reactants?.length||c.reactants.some(m=>!m.canonicalSmiles))issues.push(`${c.name}：固定组分或结构尚未明确，请先补充后重新保存清单。`);
  if(!Number.isInteger(c.scoringTarget?.reactantIndex)||!c.reactants?.[c.scoringTarget.reactantIndex])issues.push(`${c.name}：可变底物位置尚未明确。`);
 }
 return {version:'selected-substrates-v1',hash:priorityHash(entries),items:entries,issues};
}

export function assertSelectionLock(lock,candidates,selectedIds){
 if(!lock)return;
 if(lock.version!=='selected-substrates-v1'||priorityHash(lock.items)!==lock.hash||priorityHash(items(candidates))!==lock.hash)fail('已确认的底物或固定组分发生变化，请重新核对清单；不会继续生成另一组底物的条件。');
 if(selectedIds&&JSON.stringify(selectedIds)!==JSON.stringify(lock.items.map(i=>i.candidateId)))fail('所选底物与已保存清单不一致，请重新核对，不能自动增删底物。');
}

export function assertSelectionConfirmation(lock,candidates,confirmationHash){
 if(!lock)return; // Historical plans retain their original continuation path.
 assertSelectionLock(lock,candidates);
 if(confirmationHash!==lock.hash)fail('请先核对已保存的底物清单和固定组分，再确认生成条件。');
 if(lock.issues.length)fail(lock.issues.join('；'));
}

export function assertLockedScreenings(lock,screenings,{complete=false}={}){
 if(!lock)return;
 for(const row of screenings){
  const entry=lock.items.find(i=>i.candidateId===row.candidateId);
  if(!entry||JSON.stringify((row.reactants||[]).map(molecule))!==JSON.stringify(entry.reactants))fail('实验条件的底物组合偏离已确认清单，已停止保存该结果。');
 }
 if(complete&&lock.items.some(i=>!screenings.some(r=>r.candidateId===i.candidateId)))fail('实验方案遗漏了已确认底物，不能标记为全部完成。');
}
