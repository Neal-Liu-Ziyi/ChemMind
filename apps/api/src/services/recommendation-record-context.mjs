import {classifyRecommendationCompound} from './recommendation-chemistry.mjs';

export const isResearchBranch=r=>['mechanism','control'].includes(r.recordKind);
export function recommendationRecordKind(record,message=''){
 if(['substrate','mechanism','control','unresolved'].includes(record.recordKind))return record.recordKind;
 const text=[record.title,record.rationale,record.product?.name,message].filter(Boolean).join(' ');
 const concrete=record.reactants?.some(m=>m.canonicalSmiles||m.status==='validated'&&m.smiles);
 // Conservative legacy migration: never reclassify a specific substrate merely
 // because its rationale mentions a mechanism or a competing reaction.
 if(!concrete&&/缺组分对照|暗反应对照|阴性对照|negative control/iu.test(record.title||''))return 'control';
 if(!concrete&&/机理|机制|竞争路径|自由基.*转换|mechanis|competing.*pathway/iu.test(text))return 'mechanism';
 return concrete?'substrate':'unresolved';
}

const classPatterns=[['sulfonyl-azides',/磺酰叠氮|sulfonyl azide/i],['acids',/羧酸|carboxylic acid/i],['alkenes',/烯烃|alkene/i],['alcohols',/醇|alcohol/i],['amines',/胺|amine/i],['thiols',/硫醇|硫酚|thiol/i]];
const structure=m=>m.canonicalSmiles||(m.status==='validated'?m.smiles:null);
const earlierInSameSession=(a,b)=>(a.origins||[]).some(o=>o.sessionId&&Number.isFinite(Number(o.sequence))&&(b.origins||[]).some(p=>p.sessionId===o.sessionId&&Number(o.sequence)<Number(p.sequence)));

// Links are derived annotations. Original molecular identities and historical
// messages are never replaced with an inferred specific example.
export async function annotateReactionContexts(collection,bindings=[]){
 const records=collection.records;
 for(const r of records)r.recordKind=recommendationRecordKind(r,(r.origins||[]).map(o=>o.message).join(' '));
 if(!records.some(isResearchBranch)){collection.researchBranches=[];return collection;}
 const concrete=records.filter(r=>!isResearchBranch(r)&&r.reactants?.length&&r.reactants.every(m=>structure(m)));
 const tags=new Map();
 for(const r of concrete)for(const m of r.reactants){const s=structure(m);if(!tags.has(s))tags.set(s,new Set((await classifyRecommendationCompound(s)).tags.map(t=>t.id)));}
 for(const branch of records.filter(isResearchBranch)){
  const requirements=(branch.reactants||[]).map(m=>structure(m)?{smiles:structure(m)}:{tag:classPatterns.find(([,re])=>re.test(m.name||''))?.[0]});
  const compatible=r=>{
   if(!requirements.length||requirements.some(q=>!q.smiles&&!q.tag)||r.reactants.length!==requirements.length)return false;
   const visit=(index,used)=>index===requirements.length||r.reactants.some((m,i)=>!used.has(i)&&(requirements[index].smiles?structure(m)===requirements[index].smiles:tags.get(structure(m))?.has(requirements[index].tag))&&visit(index+1,new Set([...used,i])));
   return visit(0,new Set());
  };
  const groups=new Map();
  for(const r of concrete.filter(compatible)){
   const key=JSON.stringify(r.reactants.map(structure).sort());
   const option=groups.get(key)||{recordId:r.id,recordIds:[],label:r.reactants.map(m=>m.name).join(' + '),assumed:/假定|假设模型|assumed/i.test(r.reactants.map(m=>m.name).join(' ')),autoEligible:false};
   option.recordIds.push(r.id);option.autoEligible ||= earlierInSameSession(r,branch);groups.set(key,option);
  }
  const options=[...groups.values()],binding=bindings.find(b=>b.branch_record_id===branch.id||b.branchRecordId===branch.id);
  const requested=binding?.target_record_id||binding?.targetRecordId;
  const selected=options.find(o=>o.recordIds.includes(requested));
  const historical=options.filter(o=>o.autoEligible);
  const refersBack=(branch.origins||[]).some(o=>/前期|之前|此前|前面|上述|已推荐|基于.*筛选|previous|earlier|above/i.test(o.message||''));
  const automatic=!binding&&refersBack&&historical.length===1?historical[0]:null;
  const target=selected||automatic;
  branch.contextLink={status:target?'linked':options.length?'ambiguous':'unresolved',method:selected?'researcher':automatic?'unique-prior-context':null,targetRecordId:target?.recordId||null,targetRecordIds:target?.recordIds||[],label:target?.label||'',assumed:target?.assumed??true,options,
   reason:target?'关联历史模型反应，机理与产物仍属待验证假设。':binding?'原关联背景已变化，请重新选择。':options.length?'存在可用的历史反应背景，请选择适用于这条机理分支的一组。':'尚无兼容且结构完整的历史反应背景；保留机理设想，需先明确具体反应物。'};
 }
 collection.researchBranches=records.filter(isResearchBranch);
 return collection;
}

export function branchContext(branch){return {recordId:branch.id,kind:branch.recordKind,title:branch.title||branch.product?.name,rationale:branch.rationale,proposedProduct:branch.product,uncertainties:branch.uncertainties,contextLink:branch.contextLink,origins:branch.origins,authority:'historical-hypothesis; not an observation or a new substrate'};}

export function savedResearchBranches(result){
 return [...new Map([...(result.researchBranches||[]),...(result.candidates||[]).flatMap(c=>c.relatedBranches||[])].map(b=>[b.recordId,b])).values()];
}

// Read-time compatibility for old paused/completed snapshots. Keep the stored
// snapshot unchanged, and retain any historical branch rows in an archive.
export async function partitionSchemeRecommendationRecords(result){
 const records=(result.allCandidates||result.candidates||[]).map(c=>({...c,title:c.title||c.name,product:c.products?.[0],recordKind:recommendationRecordKind({...c,title:c.title||c.name,product:c.products?.[0]},(c.origins||[]).map(o=>o.message).join(' '))}));
 if(!records.some(isResearchBranch))return result;
 await annotateReactionContexts({records});
 const branches=records.filter(isResearchBranch),excluded=new Set(branches.map(b=>b.id));
 const notes=branches.map(branchContext);
 const candidates=records.filter(c=>!isResearchBranch(c)).map(c=>({...c,relatedBranches:[...new Map([...(c.relatedBranches||[]),...notes.filter(b=>b.contextLink?.targetRecordIds?.includes(c.id))].map(b=>[b.recordId,b])).values()]}));
 const output={...result,candidates,allCandidates:candidates,researchBranches:savedResearchBranches({...result,researchBranches:[...(result.researchBranches||[]),...notes]})};
 output.branchPlanArchive={...result.branchPlanArchive};
 for(const field of ['screenings','products','controls','modelReactions']){
  const rows=result[field]||[];output[field]=rows.filter(r=>!excluded.has(r.candidateId));
  output.branchPlanArchive[field]=[...(output.branchPlanArchive[field]||[]),...rows.filter(r=>excluded.has(r.candidateId))];
 }
 if(result.selectionProgress){
  const items=result.selectionProgress.items.filter(i=>!excluded.has(i.candidateId));
  output.selectionProgress={...result.selectionProgress,items,total:items.length,processed:items.filter(i=>['generated','needs-review'].includes(i.status)).length,generated:items.filter(i=>i.status==='generated').length,retainedBranches:output.researchBranches.length};
 }
 if(result.assembly){const a=result.assembly;output.assembly={...a,originalSelectedIds:a.originalSelectedIds||a.selectedIds,selectedIds:a.selectedIds.filter(id=>!excluded.has(id)),selectedCount:candidates.length,coveredCount:output.selectionProgress?.processed??a.items.filter(i=>!excluded.has(i.candidateId)).length,items:a.items.filter(i=>!excluded.has(i.candidateId))};}
 return output;
}
