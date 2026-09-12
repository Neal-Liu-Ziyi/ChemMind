export const RESEARCH_MODE_STRATEGY_VERSION='research-mode-strategy-v1';
export function auditResearchModeStrategy(input){
 const findings=[],mode=input?.researchMode,strategy=input?.strategy,design=input?.design,metrics=input?.metrics||[],hypothesisIds=input?.hypothesisIds||[],add=(code,detail,field)=>findings.push({code,detail,field});
 if(!['reaction-optimization','reaction-discovery','mechanism','undetermined'].includes(mode))add('MODE_UNKNOWN','研究模式尚未明确。','researchMode');
 if(!['single-factor','factorial','adaptive','replication','conceptual'].includes(strategy))add('STRATEGY_UNKNOWN','试验策略尚未明确。','strategy');
 if(!String(input?.modeRationale||'').trim())add('MODE_RATIONALE_MISSING','需要说明策略如何服务当前研究模式。','modeRationale');
 if(!String(input?.strategyRationale||'').trim())add('STRATEGY_RATIONALE_MISSING','需要说明为何选择该试验策略。','strategyRationale');
 if(mode==='reaction-optimization'){if(!metrics.some(m=>['maximize','minimize','target'].includes(m.goal)))add('OPTIMIZATION_OBJECTIVE_MISSING','优化需要明确目标指标。','metrics');if(!design?.factors?.length)add('OPTIMIZATION_DESIGN_MISSING','优化需要至少一个声明因素。','design');}
 if(mode==='reaction-discovery'){if(!input.controls?.length)add('DISCOVERY_CONTROL_MISSING','新反应发现需要可区分对照。','controls');if(!input.prerequisites?.length)add('DISCOVERY_PRECEDENT_MISSING','新反应发现需要记录先例或可行性缺口。','prerequisites');}
 if(mode==='mechanism'){if(hypothesisIds.length<2)add('MECHANISM_COMPETING_HYPOTHESES_MISSING','机理研究需要至少两个竞争解释。','hypothesisIds');if(!input.decisionCriteria?.length)add('MECHANISM_DISCRIMINATION_MISSING','机理研究需要区分性观察。','decisionCriteria');}
 if(strategy==='adaptive'&&(!design?.adaptiveRule||design.adaptiveRule.maxAdditionalRuns<1))add('ADAPTIVE_RULE_MISSING','自适应策略需要有界下一批规则。','design.adaptiveRule');
 if(strategy==='replication'&&(!design||new Set((design.runs||[]).filter(r=>r.role==='test').map(r=>JSON.stringify(r.settings))).size!==1||!(design.runs||[]).some(r=>r.role==='test'&&r.replicates>=2)))add('REPLICATION_SCOPE_MISSING','重复验证需要同一组合且至少两次重复。','design.runs');
 if(strategy==='factorial'&&(!design?.factors||design.factors.length<2))add('FACTORIAL_FACTORS_MISSING','完整因子设计需要至少两个因素。','design.factors');
 if(strategy==='single-factor'&&(!design?.factors||design.factors.length!==1))add('SINGLE_FACTOR_SCOPE_MISSING','单因素设计只能声明一个因素。','design.factors');
 return {version:RESEARCH_MODE_STRATEGY_VERSION,status:findings.length?'needs-review':'ready',findings,authority:'deterministic planning fit checks; no success probability, information gain or scientific conclusion'};
}
