import {useTranslation} from './localization';
export type MolecularQuality={available:boolean;reason?:string;currentBackend?:boolean;referenceStructures?:number;total:number;parseable:number;exact:number;connectivityExact:number;standardInchiExact?:number;stereoTypes?:{tetrahedral:number;doubleBond:number};orientationGate?:{accepted:number;exactAccepted:number;incorrectAccepted:number;notAccepted:number;correctNotAccepted:number};benchmark?:{name:string;sourceUri:string;totalRows:number;eligibleUnique:number};trainingOverlap?:string;stereoCases:number;stereoExact:number;stereoOnlyErrors:number;sourceKind:string;families:Array<{family:string;cases:number;exact:number}>};
export function MolecularQualitySummary({report}:{report:MolecularQuality}){
 const {t}=useTranslation();if(!report.available)return report.reason==='report-unverified'?<section><h2>{t('Molecule recognition development evaluation','分子图像识别开发评测')}</h2><p role="alert">{t('The evaluation report failed verification; its statistics are hidden.','评估报告未通过核对，暂不显示统计。')}</p></section>:null;
 const referenceNote=report.referenceStructures?t('Reference structures','参考结构')+` ${report.referenceStructures}；`+t('Variants of the same structure are correlated cases.','同一结构的图像变体不属于独立样本。'):null;
 return <section><h2>{t('Molecule recognition development evaluation','分子图像识别开发评测')}</h2>
  <p>{t('These fixed-crop tests do not measure this project’s paper accuracy or detection coverage. Parseable SMILES and rotation agreement do not prove image identity.','固定裁剪图的测试不代表本项目文献准确率或检测覆盖率。SMILES 可解析、旋转前后一致，都不能独立证明图像身份。')}</p>
  {!report.currentBackend&&<p>{t('The inference code changed; this is a historical evaluation.','推理代码已有变化；以下为历史评测。')}</p>}
  <p>{report.sourceKind==='synthetic'?t('Synthetic reference drawings','合成参考图'):report.sourceKind==='public-benchmark'?t('Public benchmark sample','公开基准样本'):t('Reference image cases','参考图案例')} · {report.total} {t('cases','例')}</p>
  {report.benchmark&&<><p><a href={report.benchmark.sourceUri} target="_blank" rel="noreferrer">{report.benchmark.name}</a> · {t('Original records','原始记录')} {report.benchmark.totalRows} · {t('Eligible unique structures','核查后的不重复结构')} {report.benchmark.eligibleUnique}</p>{report.benchmark.name==='UOB OCSR Benchmark'&&<p>{t('Labels derive from catalogue identifiers; individual images were not manually annotated.','标签由目录标识符转换，并非逐图人工标注。')}</p>}<p>{report.trainingOverlap==='known-training'?t('Known training overlap','已知包含训练样本'):report.trainingOverlap==='documented-disjoint'?t('Training separation is declared and still requires provenance review.','已声明训练集不重叠，仍需核查来源。'):t('Training overlap is unknown.','训练重叠未知。')} {t('Sample agreement is not whole-benchmark accuracy.','本次样本的一致率不能代表整个基准。')}</p></>}
  {referenceNote&&<p>{referenceNote}</p>}
  <table><thead><tr><th>{t('Check','检查项')}</th><th>{t('Count / total','数量／总数')}</th></tr></thead><tbody>
   <tr><td>{t('Parseable output','输出可解析')}</td><td>{report.parseable}/{report.total}</td></tr>
   <tr><td>{t('Full molecular identity matches label','完整分子身份（与标签一致）')}</td><td>{report.exact}/{report.total}</td></tr>
   <tr><td>{t('Connectivity, isotope and charge','连接关系、同位素及电荷')}</td><td>{report.connectivityExact}/{report.total}</td></tr>
   {report.standardInchiExact!==undefined&&<tr><td>{t('Standard InChI agreement (secondary)','标准 InChI 一致（辅助）')}</td><td>{report.standardInchiExact}/{report.total}</td></tr>}
   <tr><td>{t('Full identity on stereochemical cases','含立体信息案例的完整身份')}</td><td>{report.stereoExact}/{report.stereoCases}</td></tr>
   {report.orientationGate&&<><tr><td>{t('Accepted by consistency filter','一致性筛查接受')}</td><td>{report.orientationGate.accepted}/{report.total}</td></tr><tr><td>{t('Accepted outputs matching labels','接受结果中与标签一致')}</td><td>{report.orientationGate.exactAccepted}/{report.orientationGate.accepted}</td></tr></>}
  </tbody></table>
  {report.standardInchiExact!==undefined&&<p>{t('Standard InChI may merge some tautomeric representations; this secondary comparison does not replace strict identity checks.','标准 InChI 会合并部分互变异构表示；辅助对照不替代严格身份检查。')}</p>}
  {report.orientationGate&&<p>{t(`${report.orientationGate.incorrectAccepted} accepted outputs still differ from the labels and require image review.`,`${report.orientationGate.incorrectAccepted} 个通过一致性筛查的输出仍与标签不符，需逐图核对。`)}</p>}
  {report.stereoTypes&&<p>{t('Stereochemical reference types','立体标签类型')}：{t('Tetrahedral','四面体')} {report.stereoTypes.tetrahedral} · {t('Double bond','双键')} {report.stereoTypes.doubleBond}</p>}
  <p>{t('Only-stereochemistry mismatches','仅立体化学不符')}：{report.stereoOnlyErrors}</p><details><summary>{t('By case family','按案例类别')}</summary>{report.families.map(f=><p key={f.family}>{f.family}：{f.exact}/{f.cases}</p>)}</details><p>{t('Independent real-literature acceptance is still pending.','独立真实文献验收仍待完成。')}</p>
 </section>;
}
