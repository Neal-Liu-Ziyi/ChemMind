// Synthetic decision-support fixture; no claim of scientific validation.
export const proposalQuote='In this study, esterification with catalyst A gave 95% yield at 80 °C for 2 h.';
export function researchProposalFixture(){return {
 objective:'区分转化不足与后处理损失',
 hypotheses:[
  {id:'H1',title:'转化不足',statement:'较低的分离收率可能来自反应转化不足。',prediction:'若转化不足，反应终点应有可测量的未反应底物。',alternativeExplanation:'产物也可能在后处理阶段损失。',missingObservations:['反应终点的校准定量结果'],evidence:[{sourceId:'S1',quote:proposalQuote,relationship:'context',rationale:'该原句报告收率，但不能直接证明当前项目转化是否充分。'}]},
  {id:'H2',title:'后处理损失',statement:'较低的分离收率可能来自后处理中的产物损失。',prediction:'若后处理造成损失，处理前后采用同一校准口径的产物量应有差异。',alternativeExplanation:'反应可能尚未完成。',missingObservations:['处理前后的产物定量和回收记录'],evidence:[]}
 ],
 experiment:{objective:'比较处理前后可比的定量结果',hypothesisIds:['H1','H2'],strategy:'conceptual',strategyRationale:'先核查测量可比性，再区分转化与回收阶段。',variables:['取样阶段：处理前与处理后'],controls:['保留可追溯的校准和回收对照'],measurements:['使用同一校准口径记录底物和产物量，保留误差'],decisionCriteria:[{hypothesisId:'H1',observation:'终点仍存在明确的未反应底物',interpretation:'supports',reason:'与转化不足相容，但不能排除其他原因。'},{hypothesisId:'H2',observation:'处理后产物量显著下降且超出测量误差',interpretation:'supports',reason:'与回收阶段损失相容，需进一步检查降解等替代解释。'}],prerequisites:['确认本项目定量方法和原始数据'],stopConditions:['校准失效或样品身份不明时停止解释结果']}
};}
