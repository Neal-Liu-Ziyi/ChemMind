import {useTranslation} from './localization';
export type ComputationResult={method:string;output:unknown;programHash:string;sourceBindings:Array<{id:string;version:string;hash:string;label?:string}>;outputArtifact:{text:string;sha256:string;bytes:number};runtime:{imageId:string}};
export const computationNeedsInput=(output:unknown)=>!!output&&typeof output==='object'&&'status' in output&&output.status==='needs-input';
export function ResearchComputationResult({id,result}:{id:string;result:ComputationResult}){
 const {t}=useTranslation();
 const needsInput=computationNeedsInput(result.output);
 const download=()=>{const url=URL.createObjectURL(new Blob([result.outputArtifact.text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`computation-${id.replace(/[^a-zA-Z0-9_-]/g,'')}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section aria-label={t('Derived computation output','派生计算输出')}><h4>{result.method}</h4>{needsInput&&<p role="status">{t('Input checks did not pass. No completed numeric calculation is claimed; correct the inputs below.','输入检查未通过，尚未得到完整数值计算结果，请根据下方说明修正输入。')}</p>}<p>{t('Derived calculation — not a measured observation or proof of chemical success.','派生计算结果，不是实测观察，也不证明化学实验成功。')}</p><pre className="computation-output">{JSON.stringify(result.output,null,2)}</pre>
 <button type="button" onClick={download}>{t('Download result JSON','下载计算结果 JSON')}</button>
 <details><summary>{t('Inputs and reproducibility','输入来源与复现信息')}</summary><ul>{result.sourceBindings.map(s=><li key={s.id}>{s.label||s.id} · v{s.version}<code>{s.hash}</code></li>)}</ul><p>{t('Program digest','程序摘要')}：<code>{result.programHash}</code></p><p>{t('Output digest','输出摘要')}：<code>{result.outputArtifact.sha256}</code></p><p>{t('Runtime image','运行镜像')}：<code>{result.runtime.imageId}</code></p></details></section>;
}
