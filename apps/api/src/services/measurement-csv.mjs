export const RESULT_COLUMNS=['experiment_id','sample_id','metric_name','value','status','unit','validity','method','calibration','observed_at','recording_mode','conditions_mode','actual_conditions','deviation_reason','limit_of_detection','uncertainty','comment','source_origin','analysis_version'];
export const RESULT_REQUIRED_COLUMNS=['experiment_id','sample_id','metric_name','value','unit','observed_at'];
export function measurementTableRows(headers,records){
 headers=headers.map(h=>String(h??'').replace(/^\ufeff/,'').trim());
 if(headers.length>40||new Set(headers).size!==headers.length||!RESULT_REQUIRED_COLUMNS.every(k=>headers.includes(k)))throw new Error('请使用结果模板的列名；原始文件已保留。');
 if(!records.length||records.length>10000)throw new Error('结果表需要 1 至 10000 行数据。');
 return records.map(r=>{if(!Array.isArray(r.values)||r.values.length!==headers.length||r.values.some(v=>typeof v!=='string'||v.length>8000))throw new Error(`第 ${r.row} 行列数或单元格内容不符合要求。`);return {...Object.fromEntries(headers.flatMap((h,n)=>RESULT_COLUMNS.includes(h)?[[h,r.values[n].trim()]]:[])),row:r.row,source:r.source||null,issues:r.issues||[],warnings:r.warnings||[],unmappedColumns:headers.filter(h=>!RESULT_COLUMNS.includes(h))};});
}
const cell=v=>{const s=String(v??'');return '"'+(/^[=+\-@]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
export function measurementTemplate(experiments){
 const rows=[RESULT_COLUMNS];for(const e of experiments)for(const m of e.protocol.metrics||[])rows.push([e.id,'',m.name,'','',m.unit,'','','','','prospective','unknown','','','','','','','']);
 return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}
export function parseMeasurementCsv(text,delimiter=','){
 text=text.replace(/^\ufeff/,'');
 if(text.length>25*1024*1024)throw new Error('结果表过大。');
 const rows=[];let row=[],value='',quoted=false,afterQuote=false,lineNumber=1,rowStart=1;
 const field=()=>{row.push(value);value='';afterQuote=false;};const line=()=>{field();if(row.some(v=>v.trim()))rows.push({row:rowStart,values:row});row=[];if(rows.length>10001)throw new Error('结果表超过 10000 行。');};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){value+='"';i++;}else if(c==='"'){quoted=false;afterQuote=true;}else{value+=c;if(c==='\n'||c==='\r'&&text[i+1]!=='\n')lineNumber++;}}else if(c==='"'&&value===''){quoted=true;}else if(c===delimiter)field();else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();lineNumber++;rowStart=lineNumber;}else if(afterQuote&&c.trim())throw new Error('引号后存在非分隔内容。');else if(!afterQuote)value+=c;
  if(value.length>8000||row.length>40)throw new Error('结果表单元格或列数超过支持范围。');
 }
 if(quoted)throw new Error('结果表存在未闭合引号。');if(value||row.length)line();if(rows.length<2)throw new Error('结果表没有数据行。');
 const headers=rows.shift().values;
 return measurementTableRows(headers,rows);
}
export function measurementImportPreview(rows,experiments,file){
 const groups=new Map(),errors=[],warnings=[],invalid=new Set();
 const numeric=(s,name,row)=>{if(!s)return null;if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw new Error(`第 ${row} 行 ${name} 不是有限数值。`);return Number(s);};
 for(const r of rows){try{
  warnings.push(...(r.warnings||[]));if(r.issues?.length)throw new Error(r.issues.join('；'));
  const e=experiments.find(e=>e.id===r.experiment_id),definition=e?.protocol?.metrics?.find(m=>m.name.trim()===r.metric_name);if(!definition)throw new Error(`第 ${r.row} 行没有匹配的本项目实验／指标。`);
  const status=r.status||(/^(ND|not detected|未检出)$/i.test(r.value)?'not-detected':r.value?'measured':'missing');
  for(const [name,value,allowed] of [['status',status,['measured','not-detected','missing']],['validity',r.validity||'suspect',['valid','suspect','invalid']],['source_origin',r.source_origin||'unconfirmed',['project-experiment','literature','simulation','unconfirmed']],['recording_mode',r.recording_mode||'prospective',['prospective','historical-replay']],['conditions_mode',r.conditions_mode||'unknown',['unknown','as-approved','deviations']]])if(!allowed.includes(value))throw new Error(`第 ${r.row} 行 ${name} 的值不受支持，请核对模板选项。`);
  const metric={name:definition.name,status,value:status==='not-detected'&&/^(ND|not detected|未检出)$/i.test(r.value)?null:numeric(r.value,'value',r.row),unit:r.unit,validity:r.validity||'suspect',method:r.method||'',calibration:r.calibration||'',analysisVersion:r.analysis_version||'',limitOfDetection:numeric(r.limit_of_detection,'limit_of_detection',r.row),uncertainty:numeric(r.uncertainty,'uncertainty',r.row),comment:r.comment||''};
  if(status==='measured'?metric.value===null:metric.value!==null)throw new Error(`第 ${r.row} 行的测量状态与数值不一致，请核对。`);
  let g=groups.get(e.id);if(!g){g={experimentId:e.id,rows:[],input:{sampleId:r.sample_id,origin:r.source_origin||'unconfirmed',recordingMode:r.recording_mode||'prospective',observedAt:r.observed_at,summary:'',conditionsMode:r.conditions_mode||'unknown',actualConditions:r.actual_conditions||'',deviationReason:r.deviation_reason||'',metrics:[],files:[{fileId:file.id,sha256:file.sha256,locator:''}],impacts:e.protocol.hypothesisBindings.map(h=>({hypothesisId:h.id,effect:'inconclusive',metricNames:[],reason:'暂不改变假设，先核对测量及适用范围。'}))}};groups.set(e.id,g);}
  if(g.input.origin!==(r.source_origin||'unconfirmed')||g.input.sampleId!==r.sample_id||g.input.observedAt!==r.observed_at||g.input.conditionsMode!==(r.conditions_mode||'unknown')||g.input.actualConditions!==(r.actual_conditions||'')||g.input.deviationReason!==(r.deviation_reason||'')||g.input.recordingMode!==(r.recording_mode||'prospective'))throw new Error(`第 ${r.row} 行的样品／时间／条件与同一实验的其他行不同，请核对。`);
  if(g.input.metrics.some(m=>m.name===metric.name))throw new Error(`第 ${r.row} 行重复了同一实验的指标；原始时间序列请保留在附件中，不会覆盖前值。`);
  g.input.metrics.push(metric);g.rows.push(r.row);if(r.source)g.source={...r.source,percentConverted:!!g.source?.percentConverted||!!r.source.percentConverted};
 }catch(e){errors.push(e.message);if(experiments.some(e=>e.id===r.experiment_id))invalid.add(r.experiment_id);}}
 const drafts=[...groups.values()].filter(g=>!invalid.has(g.experimentId)).map(g=>{
  const missing=experiments.find(e=>e.id===g.experimentId).protocol.metrics.filter(d=>!g.input.metrics.some(m=>m.name===d.name));
  for(const d of missing)g.input.metrics.push({name:d.name,status:'missing',value:null,unit:d.unit,validity:'suspect',method:'',calibration:'',analysisVersion:'',limitOfDetection:null,uncertainty:null,comment:''});
  if(missing.length)warnings.push(`实验 ${g.experimentId} 未提供 ${missing.map(m=>m.name).join('、')}，已保留为缺失状态，请核对。`);
  g.input.files[0].locator=g.source?`Excel '${g.source.sheet.replaceAll("'","''")}' header ${g.source.headerRow}; rows ${g.rows.join(', ')}${g.source.percentConverted?'; percent-formatted cells with unit % multiplied by 100':''}`:`CSV rows ${g.rows.join(', ')}`;
  return g;
 });return {drafts,errors,warnings:[...new Set(warnings)],formalRecordsWritten:false};
}
