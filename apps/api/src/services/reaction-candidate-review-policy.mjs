import {encodeReaction,auditReactionElementSources} from '@auto-r/chemistry';
import {scanForSensitiveData} from '@auto-r/agent';
import {scientificGraphHash} from './scientific-graph-policy.mjs';
export const REACTION_REVIEW_VERSION='reaction-candidate-review-v1';
export const reactionCandidateHash=c=>scientificGraphHash(c);
export function reactionReviewDraft(candidate){return {title:candidate.title,reactants:candidate.reactants.map(m=>({name:m.name,smiles:m.canonicalSmiles||m.smiles})),product:{name:candidate.product.name,smiles:candidate.product.canonicalSmiles||candidate.product.smiles},rationale:candidate.rationale,hypothesisIds:[],reason:''};}
export async function validateReactionCandidateReview(input){
 if(input?.researcherConfirmed!==true)throw new Error('请确认这些结构是待验证的反应目标，而非实验结果。');
 const review=input.review,fields=['title','reactants','product','rationale','hypothesisIds','reason'];
 if(!review||Object.keys(review).some(k=>!fields.includes(k))||JSON.stringify(review).length>16000||!scanForSensitiveData(review).safe)throw new Error('Invalid reaction review');
 const text=(s,max)=>{if(typeof s!=='string'||!s.trim()||s.length>max)throw new Error('请填写完整的结构、标题和审阅说明。');return s.trim();};
 const molecule=m=>{if(!m||Object.keys(m).some(k=>!['name','smiles'].includes(k)))throw new Error('Invalid molecule fields');const smiles=text(m.smiles,1000);if(/[*>|]/.test(smiles))throw new Error('需要具体分子 SMILES，不能含未指定基团或反应表达式。');return {name:typeof m.name==='string'?m.name.trim().slice(0,200):'',smiles};};
 if(!Array.isArray(review.reactants)||!review.reactants.length||review.reactants.length>4||!Array.isArray(review.hypothesisIds)||review.hypothesisIds.length>4||new Set(review.hypothesisIds).size!==review.hypothesisIds.length||review.hypothesisIds.some(id=>typeof id!=='string'||id.length>100))throw new Error('Invalid reaction participants or hypotheses');
 const normalized={title:text(review.title,200),reactants:review.reactants.map(molecule),product:molecule(review.product),rationale:text(review.rationale,1200),hypothesisIds:review.hypothesisIds,reason:text(review.reason,1200)};
 const components=[...normalized.reactants.map(m=>({...m,role:'reactant'})),{...normalized.product,role:'product'}].map(m=>({...m,amountValue:null,amountUnit:'',equivalents:null}));
 const encoding=await encodeReaction(components);if(encoding.status!=='validated'||encoding.encodedComponentCount!==components.length)throw new Error('SMILES 校验未通过，请先修正结构。');
 const sourceAudit=await auditReactionElementSources(normalized.reactants.map(m=>m.smiles),normalized.product.smiles);
 if(sourceAudit.status!=='element-sources-present')throw Object.assign(new Error(sourceAudit.status==='missing-element-source'?`产物的 ${sourceAudit.missingProductElements.map(e=>e.symbol).join('、')} 在已列反应物中没有来源；请补充供体或修正结构。`:'无法核对产物元素来源，请先修正结构。'),{code:'REACTION_ELEMENT_SOURCE_MISSING'});
 return {review:normalized,components,encoding,sourceAudit,authority:'researcher-reviewed-planned-reaction',outcome:'unknown',evidenceBasis:'inferred',reactionVerified:false};
}
