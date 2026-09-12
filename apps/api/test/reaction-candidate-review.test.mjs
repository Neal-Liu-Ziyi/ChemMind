import test from 'node:test';
import assert from 'node:assert/strict';
import {validateReactionCandidateReview,reactionReviewDraft} from '../src/services/reaction-candidate-review-policy.mjs';
import {projectStructureSource} from '../src/services/project-structure-search.mjs';
test('reaction targets require exact review and concrete structures without inventing experimental measurements',async()=>{
 const review={title:'Software test target',reactants:[{name:'Acid',smiles:'CC(=O)O'},{name:'Alcohol',smiles:'CCO'}],product:{name:'Ester',smiles:'CCOC(C)=O'},rationale:'Synthetic planning fixture',hypothesisIds:[],reason:'Confirm as a target only.'};
 await assert.rejects(validateReactionCandidateReview({review}),/确认/);
 const result=await validateReactionCandidateReview({review,researcherConfirmed:true});assert.equal(result.encoding.status,'validated');assert.equal(result.reactionVerified,false);assert.equal(result.evidenceBasis,'inferred');assert.equal(result.outcome,'unknown');assert.ok(result.components.every(c=>c.amountValue===null&&c.equivalents===null));
 for(const smiles of ['','invalid','*C','CCO>>CC','CC |a:0|'])await assert.rejects(validateReactionCandidateReview({researcherConfirmed:true,review:{...review,product:{name:'Missing',smiles}}}));
 await assert.rejects(validateReactionCandidateReview({researcherConfirmed:true,review:{...review,yieldPercent:90}}));
 await assert.rejects(validateReactionCandidateReview({researcherConfirmed:true,review:{...review,reactants:[{name:'Nitrogen source',smiles:'N'}],product:{name:'Benzene',smiles:'c1ccccc1'}}}),{code:'REACTION_ELEMENT_SOURCE_MISSING'});
 assert.equal(result.sourceAudit.status,'element-sources-present');assert.equal(result.sourceAudit.conservation,'not-assessed');
 const draft=reactionReviewDraft({...review,reactants:review.reactants.map(m=>({...m,canonicalSmiles:m.smiles})),product:{...review.product,canonicalSmiles:review.product.smiles}});assert.equal(draft.reason,'');assert.deepEqual(draft.hypothesisIds,[]);
 const source=projectStructureSource('P',{id:'C',reactionId:'R',canonicalSmiles:'CCO',role:'product',encodingId:'E',evidenceBasis:'inferred',evidenceProvenance:{recordContract:'planned-reaction-v1'}});assert.equal(source.usable,false);assert.equal(source.evidenceBasis,'inferred');
});
