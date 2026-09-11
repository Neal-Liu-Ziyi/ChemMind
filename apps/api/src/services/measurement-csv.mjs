export const RESULT_COLUMNS=['experiment_id','sample_id','metric_name','value','status','unit','validity','method','calibration','observed_at','recording_mode','conditions_mode','actual_conditions','deviation_reason','limit_of_detection','uncertainty','comment','source_origin','analysis_version'];
const cell=v=>{const s=String(v??'');return '"'+(/^[=+\-@]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
export function measurementTemplate(experiments){
 const rows=[RESULT_COLUMNS];for(const e of experiments)for(const m of e.protocol.metrics||[])rows.push([e.id,'',m.name,'','',m.unit,'','','','','prospective','unknown','','','','','','','']);
 return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}
export function parseMeasurementCsv(text,delimiter=','){
 text=text.replace(/^\ufeff/,'');
 if(text.length>25*1024*1024)throw new Error('结果表过大。');
 const rows=[];let row=[],value='',quoted=false,afterQuote=false;
 const field=()=>{row.push(value);value='';afterQuote=false;};const line=()=>{field();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>10001)throw new Error('结果表超过 10000 行。');};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){value+='"';i++;}else if(c==='"'){quoted=false;afterQuote=true;}else value+=c;}else if(c==='"'&&value===''){quoted=true;}else if(c===delimiter)field();else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();}else if(afterQuote&&c.trim())throw new Error('引号后存在非分隔内容。');else if(!afterQuote)value+=c;
  if(value.length>8000||row.length>40)throw new Error('结果表单元格或列数超过支持范围。');
 }
 if(quoted)throw new Error('结果表存在未闭合引号。');if(value||row.length)line();if(rows.length<2)throw new Error('结果表没有数据行。');
 const headers=rows.shift().map(h=>h.replace(/^\ufeff/,'').trim());if(new Set(headers).size!==headers.length||!['experiment_id','sample_id','metric_name','value','unit','observed_at'].every(k=>headers.includes(k)))throw new Error('请使用结果模板的列名；原始文件已保留。');
 return rows.map((r,i)=>{if(r.length!==headers.length)throw new Error(`第 ${i+2} 行列数不一致。`);return {row:i+2,...Object.fromEntries(headers.map((h,n)=>[h,r[n].trim()]))};});
}
export function measurementImportPreview(rows,experiments,file){
 const groups=new Map(),errors=[],invalid=new Set();
 const numeric=(s,name,row)=>{if(!s)return null;if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw new Error(`第 ${row} 行 ${name} 不是有限数值。`);return Number(s);};
 for(const r of rows){try{
  const e=experiments.find(e=>e.id===r.experiment_id),definition=e?.protocol?.metrics?.find(m=>m.name.trim()===r.metric_name);if(!definition)throw new Error(`第 ${r.row} 行没有匹配的本项目实验／指标。`);
  const status=r.status||(/^(ND|not detected|未检出)$/i.test(r.value)?'not-detected':r.value?'measured':'missing');
  const metric={name:definition.name,status,value:status==='not-detected'&&/^(ND|not detected|未检出)$/i.test(r.value)?null:numeric(r.value,'value',r.row),unit:r.unit,validity:r.validity||'suspect',method:r.method||'',calibration:r.calibration||'',analysisVersion:r.analysis_version||'',limitOfDetection:numeric(r.limit_of_detection,'limit_of_detection',r.row),uncertainty:numeric(r.uncertainty,'uncertainty',r.row),comment:r.comment||''};
  let g=groups.get(e.id);if(!g){g={experimentId:e.id,rows:[],input:{sampleId:r.sample_id,origin:r.source_origin||'unconfirmed',recordingMode:r.recording_mode||'prospective',observedAt:r.observed_at,summary:'',conditionsMode:r.conditions_mode||'unknown',actualConditions:r.actual_conditions||'',deviationReason:r.deviation_reason||'',metrics:[],files:[{fileId:file.id,sha256:file.sha256,locator:''}],impacts:e.protocol.hypothesisBindings.map(h=>({hypothesisId:h.id,effect:'inconclusive',metricNames:[],reason:'暂不改变假设，先核对测量及适用范围。'}))}};groups.set(e.id,g);}
  if(g.input.origin!==(r.source_origin||'unconfirmed')||g.input.sampleId!==r.sample_id||g.input.observedAt!==r.observed_at||g.input.conditionsMode!==(r.conditions_mode||'unknown')||g.input.actualConditions!==(r.actual_conditions||'')||g.input.deviationReason!==(r.deviation_reason||'')||g.input.recordingMode!==(r.recording_mode||'prospective'))throw new Error(`第 ${r.row} 行的样品／时间／条件与同一实验的其他行不同，请核对。`);
  if(g.input.metrics.some(m=>m.name===metric.name))throw new Error(`第 ${r.row} 行重复了同一实验的指标；原始时间序列请保留在附件中，不会覆盖前值。`);
  g.input.metrics.push(metric);g.rows.push(r.row);
 }catch(e){errors.push(e.message);if(experiments.some(e=>e.id===r.experiment_id))invalid.add(r.experiment_id);}}
 const drafts=[...groups.values()].filter(g=>!invalid.has(g.experimentId)).map(g=>{g.input.files[0].locator=`CSV rows ${g.rows.join(', ')}`;return g;});return {drafts,errors,formalRecordsWritten:false};
}
