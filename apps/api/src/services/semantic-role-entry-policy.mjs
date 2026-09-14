import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {quoteSourceLocations} from './evidence-context-policy.mjs';

export const ROLE_ENTRY_BINDING_VERSION='role-entry-binding-v1';
function sourceMatches(evidence,card,rows){
 const row=rows.find(r=>r.id===evidence?.chunkId);
 return !!row&&row.document_id===card.documentId&&(row.chunk_set_id||row.set_id)===card.setId&&
  evidence.documentId===card.documentId&&evidence.setId===card.setId&&
  Array.isArray(evidence.pages)&&evidence.pages.length>0&&
  quoteSourceLocations(row,evidence.quote).some(m=>m.startUtf16===evidence.startUtf16&&m.endUtf16===evidence.endUtf16&&m.pages.every(p=>evidence.pages.includes(p))&&evidence.pages.every(p=>m.pages.includes(p)));
}
function roleSnapshot(role,card,rows){
 if(role?.reviewStatus!=='reviewed-source-interpretation'||!role.review?.id||!Number.isInteger(role.review.version)||role.review.version<1||!role.draftId||!sourceMatches(role.evidence,card,rows))return null;
 const e=role.evidence,row=rows.find(r=>r.id===e.chunkId);
 if(!Number.isInteger(e.subjectStartUtf16)||!Number.isInteger(e.subjectEndUtf16)||e.subjectStartUtf16<e.startUtf16||e.subjectEndUtf16>e.endUtf16||row.retrieval_text.slice(e.subjectStartUtf16,e.subjectEndUtf16)!==role.subjectText)return null;
 return {id:role.id,draftId:role.draftId,reviewId:role.review.id,reviewVersion:role.review.version,subjectText:role.subjectText,statedRole:role.statedRole,usageContext:role.usageContext,assertion:role.assertion,origin:role.origin,evidence:role.evidence};
}
function entrySnapshot(entry,card,rows){
 const evidence=entry.evidenceUnits||[entry.evidence];
 if(entry.status!=='active'||entry.bindingConflict||!entry.sourceFingerprint||!evidence.length||evidence.some(e=>!sourceMatches(e,card,rows)))return null;
 return {id:entry.id,sourceFingerprint:entry.sourceFingerprint,reviewVersion:entry.reviewVersion||0,reviewStatus:entry.reviewStatus,origin:entry.origin,binding:entry.binding,fields:entry.fields||[],evidence};
}
export function roleEntryCandidates({role,card,rows}){
 if(!card||!Array.isArray(rows)||!roleSnapshot(role,card,rows))return [];
 return (card.observations?.experiments||[]).flatMap(entry=>{
  const snapshot=entrySnapshot(entry,card,rows);return snapshot?[{entryId:entry.id,entryHash:scientificGraphHash(snapshot),snapshot}]:[];
 });
}
export function createRoleEntryBinding({role,card,rows,entryId,expectedEntryHash,confirmed}){
 if(confirmed!==true)throw new Error('请明确确认这条用途表述对应所选文献实验条目。');
 const candidate=roleEntryCandidates({role,card,rows}).find(c=>c.entryId===entryId);
 if(!candidate||candidate.entryHash!==expectedEntryHash)throw new Error('用途审阅、实验条目或来源版本已变化，请重新核对。');
 const body={version:ROLE_ENTRY_BINDING_VERSION,documentId:card.documentId,setId:card.setId,role:roleSnapshot(role,card,rows),entry:candidate.snapshot,entryHash:candidate.entryHash,relationship:'researcher-linked-source-interpretation',identityStatus:'unresolved',scientificValidation:'not-performed',formalExperiment:false};
 return structuredClone({...body,hash:scientificGraphHash(body)});
}
export function roleEntryBindingCurrent(binding,{role,card,rows}){
 if(!binding||binding.version!==ROLE_ENTRY_BINDING_VERSION)return false;
 try{
  const current=createRoleEntryBinding({role,card,rows,entryId:binding.entry?.id,expectedEntryHash:binding.entryHash,confirmed:true});
  return scientificGraphHash(current)===scientificGraphHash(binding);
 }catch{return false;}
}
