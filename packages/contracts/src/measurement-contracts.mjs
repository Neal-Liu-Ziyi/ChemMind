const string=(v,max=1200)=>typeof v==='string'&&v.length<=max;
const required=(v,name,max=1200)=>{if(!string(v,max)||!v.trim())throw new Error(`请填写${name}。`);return v.trim();};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function validateMeasurementResult(input,protocol){
 if(!input||JSON.stringify(input).length>80000)throw new Error('Invalid measurement result');
 const allowed=['sampleId','origin','recordingMode','observedAt','summary','conditionsMode','actualConditions','deviationReason','metrics','files','impacts'];
 if(Object.keys(input).some(k=>!allowed.includes(k)))throw new Error('Unsupported measurement field');
 const sampleId=required(input.sampleId,'样品身份',160),summary=required(input.summary,'结果说明',3000);
 if(input.origin!=='project-experiment')throw new Error('这里只登记已确认的本项目实测结果；文献或模拟数据不能登记为项目实测。');
 if(!['prospective','historical-replay'].includes(input.recordingMode)||!['as-approved','deviations','unknown'].includes(input.conditionsMode))throw new Error('请明确记录模式和实际条件。');
 const observedAt=new Date(input.observedAt);if(!string(input.observedAt,80)||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.observedAt)||!Number.isFinite(observedAt.getTime())||observedAt.getTime()>Date.now())throw new Error('观察时间需要明确时区，且不能晚于当前时间。');
 if(!string(input.actualConditions,3000)||!string(input.deviationReason,2000)||input.conditionsMode==='deviations'&&(!input.actualConditions.trim()||!input.deviationReason.trim()))throw new Error('请说明实际条件及偏离原因。');
 if(!Array.isArray(input.files)||!input.files.length||input.files.length>12||input.files.some(f=>!f||!string(f.fileId,100)||!/^[a-f0-9]{64}$/.test(f.sha256))||new Set(input.files.map(f=>f.fileId)).size!==input.files.length)throw new Error('请关联可核对的原始文件。');
 const definitions=protocol.metrics||[];
 if(!Array.isArray(input.metrics)||!input.metrics.length||input.metrics.length>6||new Set(input.metrics.map(m=>m?.name)).size!==input.metrics.length)throw new Error('测量指标重复或缺失。');
 const metrics=input.metrics.map(m=>{
  if(!m||!definitions.some(d=>d.name===m.name)||!['measured','not-detected','missing'].includes(m.status)||!['valid','suspect','invalid'].includes(m.validity))throw new Error('测量指标与批准方案不一致。');
  if(m.status==='measured'?!finite(m.value):m.value!==null)throw new Error('实测值必须是数值；未检出和缺失必须保留空值。');
  if(!string(m.unit,80)||!string(m.method)||!string(m.calibration)||!string(m.comment)||m.analysisVersion!=null&&!string(m.analysisVersion,200)||m.limitOfDetection!==null&&(!finite(m.limitOfDetection)||m.limitOfDetection<=0)||m.uncertainty!==null&&(!finite(m.uncertainty)||m.uncertainty<0))throw new Error('请核对单位、方法、检出限与不确定性。');
  return {name:m.name,status:m.status,value:m.value,unit:m.unit,validity:m.validity,method:m.method,calibration:m.calibration,analysisVersion:m.analysisVersion||'',limitOfDetection:m.limitOfDetection,uncertainty:m.uncertainty,comment:m.comment};
 });
 if(definitions.some(d=>!metrics.some(m=>m.name===d.name)))throw new Error('每个批准指标都应记录数值、未检出或缺失状态。');
 const ids=(protocol.hypothesisBindings||[]).map(h=>h.id);
 if(!Array.isArray(input.impacts)||input.impacts.length>4||new Set(input.impacts.map(i=>i?.hypothesisId)).size!==input.impacts.length)throw new Error('假设判断重复或无效。');
 const impacts=input.impacts.map(i=>{if(!ids.includes(i?.hypothesisId)||!['supported','contradicted','inconclusive'].includes(i.effect)||!Array.isArray(i.metricNames)||i.metricNames.some(n=>!metrics.some(m=>m.name===n)))throw new Error('假设判断没有对应本试验的指标。');return {hypothesisId:i.hypothesisId,effect:i.effect,metricNames:[...new Set(i.metricNames)],reason:required(i.reason,'判断理由')};});
 return {sampleId,summary,origin:input.origin,recordingMode:input.recordingMode,observedAt:observedAt.toISOString(),conditionsMode:input.conditionsMode,actualConditions:input.actualConditions,deviationReason:input.deviationReason,metrics,files:input.files.map(f=>({fileId:f.fileId,sha256:f.sha256,locator:string(f.locator,500)?f.locator:''})),impacts};
}
export function assessMeasurementResult(input,protocol){
 const checks=input.metrics.map(m=>{
  const definition=protocol.metrics.find(d=>d.name===m.name),flags=[];
  let normalizedValue=m.value,normalizedUnit=m.unit.trim(),normalizedLimit=m.limitOfDetection,normalizedUncertainty=m.uncertainty;
  const percent=['conversion','analytical-yield','isolated-yield','selectivity'].includes(definition.basis);
  if(percent&&definition.unit.trim()==='%'&&['fraction','1'].includes(normalizedUnit)){normalizedValue=m.value===null?null:m.value*100;normalizedLimit=m.limitOfDetection===null?null:m.limitOfDetection*100;normalizedUncertainty=m.uncertainty===null?null:m.uncertainty*100;normalizedUnit='%';}
  if(normalizedUnit!==definition.unit.trim())flags.push('unit-mismatch');
  if(m.validity!=='valid')flags.push(`measurement-${m.validity}`);
  if(!m.method.trim()||!m.calibration.trim())flags.push('method-or-calibration-missing');
  if(m.status==='missing')flags.push('missing-measurement');
  if(m.status==='not-detected'&&m.limitOfDetection===null)flags.push('detection-limit-missing');
  if(percent&&normalizedUnit==='%'&&normalizedValue!==null&&(normalizedValue<0||normalizedValue>100))flags.push('outside-percentage-range');
  return {metricName:m.name,basis:definition.basis,status:m.status,rawValue:m.value,rawUnit:m.unit,analysisVersion:m.analysisVersion||'',normalizedValue,normalizedUnit,normalizedLimit,normalizedUncertainty,usable:flags.length===0,flags};
 });
 const usable=new Set(checks.filter(c=>c.usable).map(c=>c.metricName));
 for(const impact of input.impacts)if(impact.effect!=='inconclusive'&&(input.conditionsMode==='unknown'||!impact.metricNames.length||impact.metricNames.some(n=>!usable.has(n))))throw new Error('无效、缺失或尚不能解释的测量不能用于确认支持／反对假设；请保留不确定判断。');
 const issues=checks.filter(c=>!c.usable),conditionsKnown=input.conditionsMode!=='unknown';
 return {version:'measurement-analysis-v1',checks,primaryOutcome:input.impacts.find(i=>i.hypothesisId===protocol.hypothesisBindings[0].id)?.effect||'inconclusive',nextAction:issues.length?'measurement-check':conditionsKnown?'analyze-data':'ask-researcher',summary:`已记录 ${checks.length} 项测量；${issues.length} 项存在有效性或口径问题。${issues.length?'先核查测量，不据此宣布反应失败。':'结果含义仍以已审阅的判断与适用范围为准。'}`,hypothesisApplications:[],automaticChemicalConclusion:false};
}
