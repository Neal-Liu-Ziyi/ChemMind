import {scanForSensitiveData} from '@auto-r/agent';
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const number=v=>v===null||typeof v==='number'&&Number.isFinite(v);
function input(value){
 if(!object(value))throw new Error('测量草稿格式无效。');
 const fields={sampleId:160,origin:40,recordingMode:40,observedAt:80,summary:3000,conditionsMode:40,actualConditions:3000,deviationReason:2000};
 if(Object.entries(fields).some(([k,max])=>!text(value[k],max)))throw new Error('请检查草稿的样品、时间和说明字段。');
 if(!Array.isArray(value.metrics)||value.metrics.length>6||value.metrics.some(m=>!object(m)||!text(m.name,1200)||!text(m.status,40)||!text(m.unit,80)||!text(m.validity,40)||['method','calibration','comment'].some(k=>!text(m[k],1200))||m.analysisVersion!=null&&!text(m.analysisVersion,200)||['value','limitOfDetection','uncertainty'].some(k=>!number(m[k]))))throw new Error('测量草稿指标无效。');
 if(!Array.isArray(value.files)||value.files.length>12||value.files.some(f=>!object(f)||!text(f.fileId,100)||!f.fileId||!/^([a-f0-9]{64})$/.test(f.sha256)||f.locator!=null&&!text(f.locator,500))||new Set(value.files.map(f=>f.fileId)).size!==value.files.length)throw new Error('测量草稿文件绑定无效。');
 if(!Array.isArray(value.impacts)||value.impacts.length>4||value.impacts.some(h=>!object(h)||!text(h.hypothesisId,100)||!text(h.effect,40)||!text(h.reason,1200)||!Array.isArray(h.metricNames)||h.metricNames.length>6||h.metricNames.some(n=>!text(n,1200))))throw new Error('测量草稿判断无效。');
 // Construct known fields explicitly. Confirmation/reconciliation and request
 // authority are never restored from a draft, even if sent by a client.
 return {...Object.fromEntries(Object.keys(fields).map(k=>[k,value[k]])),metrics:value.metrics.map(m=>Object.fromEntries(['name','status','value','unit','validity','method','calibration','limitOfDetection','uncertainty','comment','analysisVersion'].filter(k=>m[k]!==undefined).map(k=>[k,m[k]]))),files:value.files.map(f=>({fileId:f.fileId,sha256:f.sha256,locator:f.locator||''})),impacts:value.impacts.map(h=>({hypothesisId:h.hypothesisId,effect:h.effect,reason:h.reason,metricNames:h.metricNames}))};
}
const base=row=>({baseResultVersion:Number.isInteger(row.baseResultVersion)&&row.baseResultVersion>=0?row.baseResultVersion:null,baseContextHash:text(row.baseContextHash,100)?row.baseContextHash:null});
export function validateMeasurementDraft(key,data){
 if(key!=='batch'&&!/^result-[A-Za-z0-9_-]{1,100}$/.test(key))throw new Error('测量草稿身份无效。');
 if(data===null)return null;
 if(!object(data)||JSON.stringify(data).length>8*1024*1024||!scanForSensitiveData(data).safe)throw new Error('测量草稿内容无效或过大。');
 if(key!=='batch'){if(!text(data.reason,1200))throw new Error('草稿说明过长。');return {input:input(data.input),reason:data.reason,...base(data)};}
 if(!Array.isArray(data.rows)||data.rows.length>10000||data.rows.some(r=>!object(r)||!text(r.experimentId,100)||!r.experimentId||!text(r.reason,1200))||new Set(data.rows.map(r=>r.experimentId)).size!==data.rows.length)throw new Error('批量草稿实验记录无效或过多。');
 if(!Array.isArray(data.selected)||data.selected.some(id=>!data.rows.some(r=>r.experimentId===id))||new Set(data.selected).size!==data.selected.length||!text(data.fileId,100)||!text(data.sheet,31)||!text(data.defaultReason,1200))throw new Error('批量草稿选择无效。');
 return {rows:data.rows.map(r=>({experimentId:r.experimentId,input:input(r.input),reason:r.reason,...base(r)})),selected:data.selected,fileId:data.fileId,sheet:data.sheet,defaultReason:data.defaultReason};
}
