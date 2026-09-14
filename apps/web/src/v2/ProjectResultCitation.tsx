import {useTranslation} from './localization';
export type CitedMeasurement={input:{sampleId:string;recordingMode:string;summary:string;conditionsMode:string;actualConditions:string;metrics:Array<{name:string;method:string;calibration:string}>;files:Array<{fileId:string;locator:string}>};analysis:{checks:Array<{metricName:string;status:string;rawValue:number|null;rawUnit:string;normalizedValue:number|null;normalizedUnit:string;usable:boolean}>}};
export function ProjectResultCitation({projectId,measurement,status}:{projectId:string;measurement?:CitedMeasurement|null;status?:{current:boolean;recordCurrent?:boolean;sourceAvailable?:boolean|null;currentVersion:number|null;citedVersion:number}}){
 const {t}=useTranslation();
 return <section>
  <p>{t('Project measurement record; the excerpt is rendered from saved structured values. Original files are linked below.','项目测量记录；摘录来自已保存的结构化数值，原始文件见下方。')}</p>
  {status&&<p role="status">{t('Cited version','引用版本')} {status.citedVersion} · {status.recordCurrent&&status.sourceAvailable===false?t('Record version unchanged; original source unavailable or changed.','记录版本未变，原始来源不可用或已有变化。'):status.current?t('Current record','当前记录'):t(`Historical record; current version ${status.currentVersion??'unavailable'}`,`历史记录；当前版本 ${status.currentVersion??'不可用'}`)}</p>}
  {measurement&&<><p>{t('Sample','样品')}：{measurement.input.sampleId} · {measurement.input.recordingMode==='historical-replay'?t('Historical replay','历史回放'):t('Prospective record','前瞻记录')}</p>
   <p>{t('Researcher note','研究人员备注')}：{measurement.input.summary}</p>
   <p>{t('Actual conditions','实际条件')}：{measurement.input.conditionsMode==='as-approved'?t('Recorded as approved','记录为按批准条件'):measurement.input.actualConditions||t('Unknown','未知')}</p>
   {measurement.analysis.checks.map((c,i)=><article key={i}><strong>{c.metricName}</strong><p>{t('Recorded value','记录值')}：{c.rawValue??(c.status==='not-detected'?t('Not detected','未检出'):t('Not provided','未提供'))} {c.rawUnit}</p><p>{t('Normalized value','统一口径值')}：{c.normalizedValue??t('No numeric value','无数值')} {c.normalizedUnit}</p><p>{c.usable?t('Measurement checks passed; scientific interpretation still needs review.','测量字段检查通过；科学解释仍待核查。'):t('Unusable measurement; do not interpret it as reaction failure.','测量不可用，不能解释为反应失败。')}</p><p>{t('Method','方法')}：{measurement.input.metrics.find(m=>m.name===c.metricName)?.method}</p><p>{t('Calibration','校准')}：{measurement.input.metrics.find(m=>m.name===c.metricName)?.calibration}</p></article>)}
   {measurement.input.files.map((f,i)=><p key={f.fileId}><a href={`/api/projects/${encodeURIComponent(projectId)}/experiment-raw-files/${encodeURIComponent(f.fileId)}`} target="_blank" rel="noreferrer">{t('Original file','原始文件')} {i+1}</a> · {f.locator}</p>)}
  </>}
 </section>;
}
