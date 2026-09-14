import {useQuery} from '@tanstack/react-query';
import {useEffect,useRef,useState} from 'react';
import {useTranslation} from './localization';
export type ComputationDefinition={method:string;program:string;expectedOutput:string;limits:{maxDurationMs:number;maxOutputBytes:number}};
export const emptyComputation=():ComputationDefinition=>({method:'',program:'',expectedOutput:'',limits:{maxDurationMs:10000,maxOutputBytes:16000}});
export function computationComplete(value?:ComputationDefinition){return !!value?.method.trim()&&!!value.program.trim()&&!!value.expectedOutput.trim()&&value.method.length<=500&&value.program.length<=16000&&value.expectedOutput.length<=2000&&Number.isInteger(value.limits.maxDurationMs)&&value.limits.maxDurationMs>=100&&value.limits.maxDurationMs<=30000&&Number.isInteger(value.limits.maxOutputBytes)&&value.limits.maxOutputBytes>=1024&&value.limits.maxOutputBytes<=100000;}
export function ResearchComputationEditor({value,selectedIds,sources,onChange,projectId,version,contextHash,goal,canGenerate}:{value?:ComputationDefinition;selectedIds:string[];sources:Array<{id:string;label:string}>;onChange:(next:ComputationDefinition)=>void;projectId:string;version:number;contextHash:string;goal:string;canGenerate:boolean}){
 const {t}=useTranslation(),definition=value||emptyComputation();
 const [generating,setGenerating]=useState(false),[generationNotice,setGenerationNotice]=useState(''),[generationError,setGenerationError]=useState('');
 const active=useRef<{controller:AbortController;fingerprint:string;changed?:boolean}|null>(null);
 const generationInput={expectedVersion:version,contextHash,sourceIds:selectedIds,goal,method:definition.method,expectedOutput:definition.expectedOutput,existingProgram:definition.program},fingerprint=JSON.stringify(generationInput),latest=useRef(fingerprint);latest.current=fingerprint;
 const savedDraft=useQuery({queryKey:['computation-draft-latest',projectId],queryFn:async()=>{const r=await fetch(`/api/projects/${encodeURIComponent(projectId)}/computation-drafts`);if(!r.ok)throw new Error(t('Unable to read saved drafts','无法读取已保存草稿'));return r.json() as Promise<{draft:null|{id:string;state:string;scope:typeof generationInput;error?:string;suggestion?:{definition:ComputationDefinition|null;missingInputs:string[]}}}>;},refetchInterval:5000,refetchOnWindowFocus:false});
 const savedForScope=savedDraft.data?.draft&&JSON.stringify(savedDraft.data.draft.scope)===fingerprint?savedDraft.data.draft:null;
 const recoverable=savedForScope?.state==='completed'?savedForScope:null;
 useEffect(()=>{if(active.current&&active.current.fingerprint!==fingerprint){active.current.changed=true;active.current.controller.abort();}},[fingerprint]);
 useEffect(()=>()=>active.current?.controller.abort(),[]);
 const generate=async()=>{if(active.current)return;const pending={controller:new AbortController(),fingerprint,changed:false};active.current=pending;setGenerating(true);setGenerationError('');setGenerationNotice('');try{
  const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/computation-drafts`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...generationInput,requestId:crypto.randomUUID()}),signal:pending.controller.signal});if(response.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const body=await response.json();if(!response.ok||body.state==='failed')throw new Error(body.error||t('Draft generation failed','草稿生成失败'));
  if(latest.current!==pending.fingerprint||pending.controller.signal.aborted)return;
  if(body.state==='completed'&&body.suggestion?.definition){onChange(body.suggestion.definition);setGenerationNotice(t('Draft filled in. Review the method and inputs before marking it ready; nothing has run.','已填入计算草稿。请核对方法和输入后再设为已就绪；尚未运行。'));}
  else setGenerationNotice((body.suggestion?.missingInputs||[]).join('；')||t('Generation is still pending.','生成任务仍在处理中。'));
 }catch(error){setGenerationError(pending.controller.signal.aborted?pending.changed?t('Inputs changed; generation was cancelled and your edits were retained.','输入已修改，生成已取消，你的修改已保留。'):t('Generation cancelled; your draft was retained.','已取消生成，原草稿已保留。'):(error as Error).message);}finally{active.current=null;setGenerating(false);}};
 const restore=async()=>{if(!recoverable||active.current)return;const pending={controller:new AbortController(),fingerprint,changed:false};active.current=pending;setGenerating(true);setGenerationError('');try{
  const r=await fetch(`/api/projects/${encodeURIComponent(projectId)}/computation-drafts/${encodeURIComponent(recoverable.id)}/use`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:generationInput}),signal:pending.controller.signal});const body=await r.json();if(!r.ok)throw new Error(body.error||t('Unable to restore draft','无法恢复草稿'));
  if(latest.current!==pending.fingerprint||pending.controller.signal.aborted)return;
  if(body.suggestion?.definition){onChange(body.suggestion.definition);setGenerationNotice(t('Saved draft restored without another model call. It has not run.','已恢复保存的草稿，没有再次调用模型，尚未运行计算。'));}
 }catch(error){setGenerationError(pending.controller.signal.aborted?t('Inputs changed or recovery was cancelled; your edits were retained.','输入已改变或恢复已取消，当前修改已保留。'):(error as Error).message);}finally{active.current=null;setGenerating(false);}};
 const runtime=useQuery({queryKey:['computation-runtime'],queryFn:async()=>{const r=await fetch('/api/research-computation/runtime');if(!r.ok)throw new Error(t('Computation runtime unavailable','无法读取计算环境'));return r.json() as Promise<{ready:boolean;reason?:string}>;},staleTime:30000});
 return <fieldset className="research-computation-editor"><legend>{t('Computation setup','计算配置')}</legend>
 <p>{runtime.isPending?t('Checking runtime…','正在检查运行环境…'):runtime.data?.ready?t('Restricted computation environment available','受限计算环境可用'):t('Computation environment is not ready; you can retain a draft.','计算环境尚未准备好，可以先保留草稿。')}</p>
 <button type="button" disabled={!canGenerate||generating||!selectedIds.length||selectedIds.length>20||!goal.trim()} onClick={()=>void generate()}>{generating?t('Drafting…','正在起草…'):t('Draft computation automatically','自动起草计算')}</button>{generating&&<button type="button" onClick={()=>active.current?.controller.abort()}>{t('Cancel generation','取消生成')}</button>}
 <p>{t('Drafting sends this goal, selected inputs and project requirements to your configured model. It does not run the calculation.','起草会将目标、所选输入和项目要求发送至已配置的模型，不运行计算。')}</p>
 {recoverable&&<button type="button" disabled={!canGenerate||generating} onClick={()=>void restore()}>{t('Restore saved draft','恢复已保存草稿')}</button>}
 {!generating&&savedForScope?.state==='running'&&<p role="status">{t('The earlier draft is still being generated; its result will be retained.','此前草稿仍在生成，结果会保留。')}</p>}
 {!generating&&!generationError&&savedForScope?.state==='failed'&&<p role="status">{t('Previous generation did not finish: ','上次起草未完成：')}{savedForScope.error}</p>}
 {!generating&&!generationNotice&&savedForScope?.state==='needs-input'&&<p role="status">{savedForScope.suggestion?.missingInputs.join('；')}</p>}
 {generationError&&<p role="alert">{generationError}</p>}{generationNotice&&<p role="status">{generationNotice}</p>}
 <label>{t('Calculation method','计算方法')}<input maxLength={500} value={definition.method} onChange={e=>onChange({...definition,method:e.target.value})} placeholder={t('For example: linear least-squares fit','例如：线性最小二乘拟合')}/></label>
 <label>{t('Expected output','预期输出')}<textarea aria-label={t('Expected output','预期输出')} maxLength={2000} value={definition.expectedOutput} onChange={e=>onChange({...definition,expectedOutput:e.target.value})}/></label>
 <p>{t('Select the input records below. Editing a calculation returns it to waiting; mark it ready after checking it. Saving a ready action schedules execution.','在下方选择输入依据。修改计算后会恢复为等待输入；核对后再设为已就绪。已就绪的行动保存后会进入执行队列。')}</p>
 <details><summary>{t('Python program and input preview','Python 程序与输入预览')}</summary>
 <p>{t('INPUT maps selected source IDs to their saved data. Assign a JSON-compatible object to RESULT. No network or host files are available.','INPUT 按所选来源 ID 提供已保存的数据。将计算输出赋给 RESULT（JSON 对象）。程序无法使用网络或主机文件。')}</p>
 <label>{t('Python program','Python 程序')}<textarea aria-label={t('Python program','Python 程序')} className="computation-program" spellCheck={false} maxLength={16000} rows={10} value={definition.program} onChange={e=>onChange({...definition,program:e.target.value})}/></label>
 <pre className="computation-output">{JSON.stringify(Object.fromEntries(sources.filter(s=>selectedIds.includes(s.id)).map(s=>[s.id,s])),null,2)}</pre>
 </details>
 <label>{t('Maximum time (seconds)','最长运行时间（秒）')}<input type="number" min={0.1} max={30} step={0.1} value={definition.limits.maxDurationMs/1000} onChange={e=>onChange({...definition,limits:{...definition.limits,maxDurationMs:Math.round(Number(e.target.value)*1000)}})}/></label>
 <label>{t('Maximum output (bytes)','输出上限（字节）')}<input type="number" min={1024} max={100000} step={1} value={definition.limits.maxOutputBytes} onChange={e=>onChange({...definition,limits:{...definition.limits,maxOutputBytes:Number(e.target.value)}})}/></label>
 <p>{t('Memory: 256 MB · temporary storage: 16 MB. Outputs are derived calculations, not measured results.','内存上限 256 MB，临时存储上限 16 MB。输出是派生计算结果，不是实测数据。')}</p>
 </fieldset>;
}
