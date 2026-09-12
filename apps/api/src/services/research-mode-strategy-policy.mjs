import {checkExperimentalDesign} from '@auto-r/contracts/experiment-design';

export const RESEARCH_MODE_STRATEGY_VERSION='research-mode-strategy-v2';
export function auditResearchModeStrategy(input,checked=checkExperimentalDesign(input)){
 const reviewTopics={
  'reaction-optimization':['comparable-baseline-and-measurement','replication-and-uncertainty'],
  'reaction-discovery':['precedent-scope-and-product-identity','feasibility-and-discriminating-controls'],
  mechanism:['competing-explanations-and-observations','confounding-and-measurement-validity']
 }[input.researchMode]||[];
 // Prerequisites are unresolved tasks, not a checklist of completed reviews.
 // Reuse the approval contract so readiness cannot require both empty and
 // nonempty prerequisites or contradict its definition of replicated runs.
 return {
  version:RESEARCH_MODE_STRATEGY_VERSION,
  designVersion:checked.version,
  status:checked.status==='passed'?'ready':'needs-review',
  findings:checked.findings.map(f=>({...f})),
  reviewTopics,
  scientificValidation:'not-assessed',
  authority:'Shared design structure/resource checks. Review topics are unscored scientific considerations, not additional approval gates or validated findings.'
 };
}
