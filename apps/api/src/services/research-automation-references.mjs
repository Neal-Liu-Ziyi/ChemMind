import crypto from 'node:crypto';
const automationHash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const automationError=(message,statusCode)=>Object.assign(new Error(message),{statusCode});

export function normalizeReferenceCandidates(input=[]){
 if(!Array.isArray(input)||input.length>120)throw automationError('Use a reference list containing at most 120 structures.',400);
 const ids=new Set();
 return input.map((v,i)=>{
  if(!v||typeof v!=='object')throw automationError('Each reference needs a name, SMILES and source.',400);
  const row={id:String(v.id||`R${i+1}`),name:String(v.name||''),smiles:String(v.smiles||''),source:String(v.source||''),role:String(v.role||'partner'),coReactants:Array.isArray(v.coReactants)?v.coReactants.map(String):[]};
  if(ids.has(row.id)||!row.name.trim()||!row.smiles.trim()||!row.source.trim()||row.id.length>100||row.name.length>250||row.smiles.length>1000||row.source.length>1600||row.role.length>200||row.coReactants.length>3||row.coReactants.some(s=>s.length>1000))throw automationError('Reference identities must be unique; provide bounded names, SMILES and source descriptions.',400);
  ids.add(row.id);return row;
 });
}

export async function reviewReferenceCandidates({references,model,schema,sources,contract,prepare,encode,save,run}){
 const candidates=[],drafts=[],summaries=[],gaps=[];
 for(let offset=0;offset<references.length;offset+=8){
  const batch=references.slice(offset,offset+8);
  const output=await model(`references${offset/8}`,schema,{sources,requiredCandidates:batch,task:'Retrospective review of researcher-supplied REQUIRED reference candidates. Return one assessment for EVERY supplied structure, preserving its exact SMILES. These are supplied inputs, not independent discoveries. Name structures, explain reaction sites, rationale, knowledge-transfer applicability and limitations. coReactants and role describe each reference reaction context; assess that context, do not silently replace it with the benchmark. Within-scope but untested reactivity is scopeFit=fits with uncertainty, not proof of success. If identity or scope conflicts, retain it with the conflict. Do not use historical yields as predictions. Do not add extra candidates in this batch.'},6500);
  drafts.push(...output.candidates);summaries.push(output.summary);gaps.push(...output.gaps);
  const encodedDrafts=await Promise.all(output.candidates.map(async d=>({draft:d,encoded:await encode(d.smiles)})));
  for(const ref of batch){
   const referenceStructure=await encode(ref.smiles);
   const match=encodedDrafts.find(d=>referenceStructure.status==='validated'&&d.encoded.status==='validated'&&d.encoded.canonicalSmiles===referenceStructure.canonicalSmiles);
   const draft=match?.draft||{name:ref.name,smiles:ref.smiles,rationale:'Required reference retained; the model has not returned a matching assessment.',reactionSites:[],uncertainty:['Review is incomplete.'],scopeFit:'uncertain',scopeReason:'Awaiting an exact-structure assessment.',evidence:[],transfer:[]};
   const [candidate]=await prepare([draft],sources,{...contract,fixedComponents:ref.coReactants.length?ref.coReactants:contract.fixedComponents},{id:'reference',name:ref.role,smarts:''});
   candidate.id=`C-${automationHash({run:run.id,revision:run.revision,reference:ref.id}).slice(0,20)}`;
   candidate.origin='researcher-reference';candidate.reference={...ref,reviewed:!!match};candidate.transfer=draft.transfer||[];
   if(!match)candidate.disposition='reference-pending';
   candidates.push(candidate);
  }
  await save({candidates,rawDrafts:drafts,summary:summaries.join('\n\n'),limitations:gaps,referenceCoverage:{required:references.length,retained:candidates.length,reviewed:candidates.filter(c=>c.reference.reviewed).length}});
 }
 return {candidates,rawDrafts:drafts,summary:summaries.join('\n\n'),limitations:gaps,referenceCoverage:{required:references.length,retained:candidates.length,reviewed:candidates.filter(c=>c.reference.reviewed).length}};
}
