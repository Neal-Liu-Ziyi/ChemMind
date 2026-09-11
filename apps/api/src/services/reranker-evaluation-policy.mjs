export function summarizeRerankerEvaluation(reports,suite){
 const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
 const strategies=reports.map(report=>{
  const groups=new Map();
  for(const c of report.cases){const group=suite.cases.find(t=>t.id===c.id)?.groupId||c.id;if(!groups.has(group))groups.set(group,[]);groups.get(group).push(c.metrics[5].knownEvidenceRecall??0);}
  const elapsed=report.cases.map(c=>c.elapsedMs).sort((a,b)=>a-b),middle=Math.floor(elapsed.length/2);
  return {strategy:report.adapter,cases:report.cases.length,documentHits5:report.cases.filter(c=>c.metrics[5].knownPositiveRecall===1).length,evidenceHits5:report.cases.filter(c=>c.metrics[5].knownEvidenceRecall===1).length,familyMeanEvidenceRecall5:mean([...groups.values()].map(mean)),medianElapsedMs:elapsed.length%2?elapsed[middle]:mean(elapsed.slice(middle-1,middle+1)),maxElapsedMs:elapsed.at(-1)||0,sourceViolations:report.cases.reduce((n,c)=>n+c.sourceViolations.length,0)};
 });
 return {strategies,fullCorpusAccuracyEstablished:reports.length>0&&reports.every(r=>r.heldOutAcceptanceEligible),defaultChangeRecommended:false,decisionRule:'No automatic default switch from incomplete labels. Compare regressions, evidence selection, latency, and independent full-corpus validation.'};
}
