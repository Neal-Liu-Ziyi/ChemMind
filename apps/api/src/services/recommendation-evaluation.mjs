// Descriptive coverage only: scores are not probabilities and no success threshold
// is invented. All observations (including failures) remain in the export.
export function recommendationEvaluation(run){
 const items=run.result?.assessments||[],selected=new Set(run.result?.portfolio?.selectedIds||[]),observations=run.observations||[];
 const observed=new Set(observations.map(o=>o.candidate_id));
 const groups=new Map();for(const row of observations){const o=row.observation,key=JSON.stringify([o.method,o.unit,o.costCurrency]);const g=groups.get(key)||{method:o.method,unit:o.unit,costCurrency:o.costCurrency,experiments:0,measured:0,failed:0,notDetected:0,inconclusive:0,knownActualCost:0,missingCosts:0};g.experiments++;if(o.status==='measured')g.measured++;else if(o.status==='failed')g.failed++;else if(o.status==='not-detected')g.notDetected++;else g.inconclusive++;if(o.actualCost==null)g.missingCosts++;else g.knownActualCost+=o.actualCost;groups.set(key,g);}
 return {recordingMode:run.freeze?.recording_mode||'not-frozen',candidateCount:items.length,selectedCount:selected.size,testedCandidates:observed.size,testedSelected:[...selected].filter(id=>observed.has(id)).length,notYetTested:[...selected].filter(id=>!observed.has(id)),observationCount:observations.length,measurementGroups:[...groups.values()],boundary:'Descriptive coverage only; no inferred success rate, calibration or causal improvement. Measurement methods and units remain separate. Prospectivity is researcher-declared.'};
}
export function observationCsv(run){
 const headers=['freeze_id','recording_mode','candidate_id','candidate','selected','priority_score','lower_bound','upper_bound','experiment_id','status','observed_at','conditions','method','value','unit','actual_cost','currency','information_learned'];
 const rows=(run.observations||[]).map(row=>{const a=run.result.assessments.find(x=>x.candidateId===row.candidate_id),o=row.observation;return [run.freeze?.id,run.freeze?.recording_mode,row.candidate_id,a?.name,run.result.portfolio.selectedIds.includes(row.candidate_id),a?.score,...a?.range||['',''],o.experimentId,o.status,o.observedAt,o.conditions,o.method,o.value,o.unit,o.actualCost,o.costCurrency,o.informationLearned];});
 const cell=v=>`"${String(v??'').replace(/^[\s]*[=+@\-]/,"'$&").replaceAll('"','""')}"`;
 return '\uFEFF'+[headers,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
}
