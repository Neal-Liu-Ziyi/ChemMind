import {encodeMolecule,depictMolecule,auditReactionElementSources} from '@auto-r/chemistry';
import {researchEvidenceSource} from './research-proposal-policy.mjs';

const string={type:'string',maxLength:1200};
const strings={type:'array',maxItems:5,items:string};
const molecule={type:'object',additionalProperties:false,required:['name','smiles'],properties:{name:{type:'string',maxLength:200},smiles:{type:'string',maxLength:1000}}};
export const reactionCandidatesSchema={type:'array',maxItems:3,items:{type:'object',additionalProperties:false,required:['title','reactants','product','basis','rationale','evidence','uncertainties','validationPlan','missingInformation'],properties:{title:{type:'string',maxLength:200},reactants:{type:'array',maxItems:4,items:molecule},product:molecule,basis:{type:'string',enum:['hypothesis','literature-linked']},rationale:string,evidence:{type:'array',maxItems:5,items:{type:'object',additionalProperties:false,required:['sourceId','quote'],properties:{sourceId:{type:'string',maxLength:100},quote:string}}},uncertainties:strings,validationPlan:strings,missingInformation:strings}}};
export const REACTION_CANDIDATE_INSTRUCTIONS=`When the user requests candidate products, product SMILES, substrate recommendations or a reaction proposal, return up to three reactionCandidates as structured planning drafts. Otherwise return []. Do not infer an exact substrate from an ambiguous name/image. Use empty product.smiles and missingInformation when product identity is undetermined; proposed specific example substrates must be explicitly identified as assumptions in rationale and uncertainties. Use concrete SMILES only (not R groups, SMARTS or wildcard atoms). Every non-hydrogen element in a proposed product needs a declared input source. If an atom donor is missing, retain that gap rather than inventing a reagent or declaring a complete reaction. The application checks element presence, not stoichiometric balance or atom mapping. Include plausible alternatives and observations that would distinguish them, without inventing conditions or outcomes. basis may be literature-linked only with exact quotations and source IDs supplied in this turn; a matching quote is not proof of reaction entailment. General-model suggestions are hypotheses, not specialist reaction-model predictions or experimental results. Do not say SMILES are validated: the application checks structures separately. Keep prose concise and avoid duplicating all card fields in answer.`;
const clip=(value,max=1200)=>typeof value==='string'?value.trim().slice(0,max):'';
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
  for(const [index,draft] of drafts.slice(0,3).entries()){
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
    if(structureStatus==='invalid')card.warnings.push('部分 SMILES 无效或含未指定原子，不能作为已校验结构使用。');
    const sourceAudit=await auditReactionElementSources(reactants.map(m=>m.canonicalSmiles||m.smiles),product.canonicalSmiles||product.smiles);
    cards.push({...card,sourceAudit,reactionSvg:diagram({...card,sourceAudit})});
  }
  return cards;
}

export function recentReactionCandidateContext(jobs){
  const previous=[...jobs].reverse().find(j=>j.state==='completed'&&j.result?.reactionCandidates?.length);
  if(!previous)return null;
  const compact=m=>({name:m.name,smiles:m.canonicalSmiles||m.smiles,structureStatus:m.status});
  return {jobId:previous.id,authority:'previous planning hypotheses, not scientific observations or current-turn citations',candidates:previous.result.reactionCandidates.slice(0,3).map(c=>({id:c.id,title:c.title,sourceAudit:c.sourceAudit?{status:c.sourceAudit.status,missingProductElements:c.sourceAudit.missingProductElements,untracedProductIsotopes:c.sourceAudit.untracedProductIsotopes,conservation:c.sourceAudit.conservation}:null,basis:c.basis,reactants:c.reactants.map(compact),product:compact(c.product),rationale:clip(c.rationale,500),uncertainties:c.uncertainties.slice(0,2).map(v=>clip(v,200))}))};
}
