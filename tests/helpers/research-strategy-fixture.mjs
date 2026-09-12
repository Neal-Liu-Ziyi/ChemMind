import {experimentDesignFixture} from './experiment-design-fixture.mjs';

// Synthetic design labels, not experimental instructions.
export function researchStrategyFixture(mode,strategy,hypothesisIds=['H1','H2']){
 const fixture=experimentDesignFixture(hypothesisIds);
 const input={objective:'Compare synthetic strategy alternatives',researchMode:mode,hypothesisIds,...fixture,strategy};
 if(mode==='reaction-optimization')input.metrics[0].goal='maximize';
 if(strategy==='single-factor'||strategy==='adaptive'){
  input.design.factors=[fixture.design.factors[0]];
  input.design.runs=fixture.design.runs.filter(r=>['R1','R3'].includes(r.id)).map(r=>({...r,settings:[r.settings[0]]}));
  if(strategy==='adaptive')input.design.adaptiveRule={trigger:'Review the initial observations.',nextBatchRule:'Propose at most two additional tests within declared levels.',maxAdditionalRuns:2};
 }
 if(strategy==='replication'){
  input.design.factors=fixture.design.factors.map(f=>({...f,levels:[f.levels[0]]}));
  input.design.runs=[{...fixture.design.runs[0],replicates:2}];
 }
 return input;
}
