import {encodeMolecule,depictMolecule,auditReactionElementSources} from '@auto-r/chemistry';
import {researchEvidenceSource} from './research-proposal-policy.mjs';
import {classifyRecommendationCompound} from './recommendation-chemistry.mjs';
import {collectReactionCandidates} from './reaction-candidate-collection.mjs';
import {recommendationRecordKind,isResearchBranch} from './recommendation-record-context.mjs';

const string={type:'string',maxLength:1200};
const strings={type:'array',maxItems:5,items:string};
const molecule={type:'object',additionalProperties:false,required:['name','smiles'],properties:{name:{type:'string',maxLength:200},smiles:{type:'string',maxLength:1000}}};
export const reactionCandidatesSchema={type:'array',maxItems:12,items:{type:'object',additionalProperties:false,required:['title','reactants','product','basis','rationale','evidence','uncertainties','validationPlan','missingInformation'],properties:{title:{type:'string',maxLength:200},reactants:{type:'array',maxItems:4,items:molecule},product:molecule,basis:{type:'string',enum:['hypothesis','literature-linked']},rationale:string,evidence:{type:'array',maxItems:5,items:{type:'object',additionalProperties:false,required:['sourceId','quote'],properties:{sourceId:{type:'string',maxLength:100},quote:string}}},uncertainties:strings,validationPlan:strings,missingInformation:strings}}};
export const REACTION_CANDIDATE_INSTRUCTIONS=`When the user requests candidate products, product SMILES, substrate recommendations or a reaction proposal, return up to twelve reactionCandidates as structured planning drafts. For a broad substrate request, propose 6–10 chemically justified examples across relevant substrate classes in the FIRST answer, explaining their role and limits. Respect narrower requested counts and scope; do not invent extra candidates to fill a quota. Include a concise class/name/reason overview in the answer. A conditions-only request should use researchScheme rather than add unrelated substrates. Otherwise return []. Do not infer an exact substrate from an ambiguous name/image. Use empty product.smiles and missingInformation when product identity is undetermined; proposed specific example substrates must be explicitly identified as assumptions in rationale and uncertainties. Use concrete SMILES only (not R groups, SMARTS or wildcard atoms). Every non-hydrogen element in a proposed product needs a declared input source. If an atom donor is missing, retain that gap rather than inventing a reagent or declaring a complete reaction. The application checks element presence, not stoichiometric balance or atom mapping. Include plausible alternatives and observations that would distinguish them, without inventing conditions or outcomes. basis may be literature-linked only with exact quotations and source IDs supplied in this turn; a matching quote is not proof of reaction entailment. General-model suggestions are hypotheses, not specialist reaction-model predictions or experimental results. Do not say SMILES are validated: the application checks structures separately. Keep prose concise and avoid duplicating all card fields in answer.`;
reactionCandidatesSchema.items.required.push('variableReactantIndices');
reactionCandidatesSchema.items.required.push('recordKind');
reactionCandidatesSchema.items.properties.recordKind={type:'string',enum:['substrate','mechanism','control','unresolved'],description:'substrate for a concrete recommended molecule/reaction; mechanism for a pathway or competing product explanation; control for an experimental control; unresolved for a proposal with no identified molecule. Mechanism/control records are retained but do not create scored substrate candidates.'};
reactionCandidatesSchema.items.properties.variableReactantIndices={type:'array',maxItems:4,items:{type:'integer',minimum:0,maximum:3},description:'Zero-based indices of substrates being explored, according to the current goal. Common fixed reactants are NOT scoring targets. For fixed sulfonyl azide/alkene and proposed methanol, select methanol. Use [] when the role is genuinely unresolved; do not default to the first reactant.'};
const clip=(value,max=1200)=>typeof value==='string'?value.trim().slice(0,max):'';
export const REACTION_COMPARISON_INSTRUCTIONS=`Keep the current substrate exploration axis: when reactants are fixed, preserve their exact identities across recommendations and vary only the requested component. Record variableReactantIndices explicitly, including for the baseline. Do not mix alkene screening into third-component screening unless the researcher requests it. If multiple axes are explicitly requested, keep separate fixed-background comparison groups. A baseline can participate in both groups; it is one physical reaction, not a new recommendation for every reactant. Reusing or summarizing earlier recommendations must preserve their roles and fixed backgrounds, not reinterpret them from scratch. When the user refers to earlier screened/recommended reactants, resolve them from concreteBackgrounds and earlier saved structures, preserving any model-substrate assumptions. Never replace known identities with unspecified classes. If several compatible backgrounds remain, ask one concise choice rather than repeating all inputs. Label mechanisms, competing pathways and control proposals with recordKind=mechanism/control; do not count them as new substrates. An unknown proposed product does not invalidate a known substrate identity.`;
const lines=value=>Array.isArray(value)?value.slice(0,5).map(v=>clip(v)).filter(Boolean):[];
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
async function structure(value){
  const name=clip(value?.name,200),smiles=clip(value?.smiles,1000);
  if(!smiles)return {name,smiles,status:'missing',canonicalSmiles:null,svg:null};
  // Wildcards are useful query patterns but not fully specified candidate molecules.
  if(smiles.includes('*')||String(value.smiles).trim().length>1000)return {name,smiles,status:'invalid',canonicalSmiles:null,svg:null};
  try{const encoded=await encodeMolecule(smiles);return {name,smiles,status:encoded.status,canonicalSmiles:encoded.status==='validated'?encoded.canonicalSmiles:null,svg:encoded.status==='validated'?await depictMolecule(encoded.canonicalSmiles):null};}
  catch{return {name,smiles,status:'invalid',canonicalSmiles:null,svg:null};}
}
function diagram(candidate){
  if(candidate.structureStatus!=='validated')return null;
  const count=candidate.reactants.length,width=(count+1)*300+70;
  const parts=[...candidate.reactants,candidate.product].map((m,i)=>{const x=i*300+(i===count?70:0);return `<g transform="translate(${x},65)">${m.svg}<text x="140" y="200" text-anchor="middle" font-size="13">${escape(m.name.slice(0,32))}</text></g>`;}).join('');
  const plus=candidate.reactants.slice(1).map((_,i)=>`<text x="${(i+1)*300-12}" y="155" font-size="24">+</text>`).join('');
  const arrow=count*300;
  const auditNote=candidate.sourceAudit?.status==='missing-element-source'?`Missing input element source: ${candidate.sourceAudit.missingProductElements.map(e=>e.symbol).join(', ')}. Candidate incomplete.`:'Element presence is not atom balance; reaction feasibility and mapping are unverified.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="310" viewBox="0 0 ${width} 310"><rect width="100%" height="100%" fill="white"/><text x="16" y="25" font-size="17">${escape(candidate.title.slice(0,70))}</text><text x="16" y="47" font-size="13" fill="#8a5a20">Candidate hypothesis — not an observed reaction</text>${parts}${plus}<path d="M${arrow} 150 h55 l-10 -6 m10 6 l-10 6" fill="none" stroke="#222" stroke-width="2"/><text x="16" y="298" font-size="12" fill="#555">${escape(auditNote)}</text></svg>`;
}

export async function prepareReactionCandidates(drafts,sources=[]){
  if(!Array.isArray(drafts))return [];
  const byId=new Map(sources.map(s=>[s.id,s]));
  const cards=[];
  for(const [index,draft] of drafts.slice(0,12).entries()){
    if(!draft||typeof draft!=='object')continue;
    const reactants=[];
    for(const reactant of (Array.isArray(draft.reactants)?draft.reactants:[]).slice(0,4))reactants.push(await structure(reactant));
    const product=await structure(draft.product);
    const evidence=[],warnings=[];
    for(const item of (Array.isArray(draft.evidence)?draft.evidence:[]).slice(0,5)){
      const source=byId.get(item?.sourceId),quote=clip(item?.quote),sourceText=source?.text||source?.textContent||'';
      if(!quote||!source||!sourceText.includes(quote)){warnings.push('部分来源或摘录未通过核查，未作为候选依据。');continue;}
      evidence.push({sourceId:source.id,title:source.title||source.documentTitle||source.id,quote,pages:source.pages||(source.pageNumber?[source.pageNumber]:[]),kind:source.kind||'unknown',source:researchEvidenceSource(source,quote)});
    }
    if(draft.basis==='literature-linked'&&!evidence.length)warnings.push('未找到可核查的引用，当前候选按研究假设展示。');
    const missingInformation=lines(draft.missingInformation);
    if(!reactants.length||reactants.some(m=>m.status==='missing'))missingInformation.push('需要明确反应底物的具体结构。');
    if(product.status==='missing')missingInformation.push('产物结构尚未确定，暂不提供可用的产物 SMILES。');
    const structureStatus=[...reactants,product].some(m=>m.status==='invalid')?'invalid':!reactants.length||[...reactants,product].some(m=>m.status==='missing')?'incomplete':'validated';
    const card={id:`reaction-candidate-${index+1}`,title:clip(draft.title,200)||`Reaction candidate ${index+1}`,basis:evidence.length&&draft.basis==='literature-linked'?'literature-linked':'hypothesis',authority:'planning-draft',reactionVerified:false,structureStatus,reactants,product,rationale:clip(draft.rationale),evidence,uncertainties:lines(draft.uncertainties),validationPlan:lines(draft.validationPlan),missingInformation:[...new Set(missingInformation)],warnings:[...new Set(warnings)]};
    card.recordKind=recommendationRecordKind({...card,recordKind:draft.recordKind});
    card.variableReactantIndices=[...new Set(Array.isArray(draft.variableReactantIndices)?draft.variableReactantIndices:[])].filter(i=>Number.isInteger(i)&&i>=0&&i<reactants.length);
    card.substrateClasses=[];
    if(!isResearchBranch(card))for(const reactantIndex of card.variableReactantIndices){
      const m=reactants[reactantIndex];
      try{const classification=await classifyRecommendationCompound(m.canonicalSmiles||m.smiles);card.substrateClasses.push({reactantIndex,name:m.name,...classification});}
      catch{card.warnings.push(`${m.name} 的结构分类暂不可用；候选仍保留。`);}
    }
    if(structureStatus==='invalid')card.warnings.push('部分 SMILES 无效或含未指定原子，不能作为已校验结构使用。');
    const sourceAudit=await auditReactionElementSources(reactants.map(m=>m.canonicalSmiles||m.smiles),product.canonicalSmiles||product.smiles);
    cards.push({...card,sourceAudit,reactionSvg:diagram({...card,sourceAudit})});
  }
  return cards;
}

export function recentReactionCandidateContext(jobs){
  const collection=collectReactionCandidates(jobs);if(!collection.total)return null;
  const compact=m=>({name:m.name,smiles:m.canonicalSmiles||m.smiles,structureStatus:m.status});
  const visible=collection.records.filter(c=>!isResearchBranch(c)).slice(-24);
  // Standalone suggestions must not evict the earlier full model reaction.
  const backgrounds=[...new Map(collection.records.filter(c=>!isResearchBranch(c)&&c.reactants.length>1&&c.reactants.every(m=>m.canonicalSmiles)).map(c=>[JSON.stringify(c.reactants.map(m=>m.canonicalSmiles).sort()),{recordId:c.id,reactants:c.reactants.map(compact),variableReactantIndices:c.variableReactantIndices,authority:'saved model background; retain original assumptions'}])).values()];
  return {jobId:collection.records.at(-1).origins.at(-1).jobId,total:collection.total,omittedCount:collection.total-visible.length,authority:'previous planning hypotheses, not scientific observations or current-turn citations; use candidateCollectionRequest to summarize the complete saved set without truncation',concreteBackgrounds:backgrounds,researchBranches:collection.records.filter(isResearchBranch).slice(-8).map(c=>({title:c.title,kind:c.recordKind,rationale:clip(c.rationale,500),product:compact(c.product)})),candidates:visible.map(c=>({id:c.id,recordKind:c.recordKind,origins:c.origins.map(o=>({jobId:o.jobId,candidateId:o.candidateId,basis:o.basis})),title:c.title,basis:c.basis,variableReactantIndices:c.variableReactantIndices,sourceAudit:c.origins.at(-1).sourceAudit,reactants:c.reactants.map(compact),product:compact(c.product),rationale:clip(c.rationale,500),uncertainties:c.uncertainties.map(v=>clip(v,200))}))};
}
