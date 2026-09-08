import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {RotateCcw,Trash2} from 'lucide-react';
import {api} from './api';
import {useTranslation} from './localization';

export function RecycleBinPanel({onRestored}:{onRestored:()=>Promise<unknown>}) {
  const {t}=useTranslation();const [open,setOpen]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const data=useQuery({queryKey:['recycle-bin'],queryFn:api.recycleBin,enabled:open});
  const restore=async(kind:'project'|'program',id:string)=>{
    setBusy(id);setError('');try{await api.restoreTrashItem(kind,id);await onRestored();await data.refetch();}catch(e){setError((e as Error).message);}finally{setBusy('');}
  };
  return <section className="recycle-bin-panel">
    <button className="button button-secondary" type="button" aria-expanded={open} onClick={()=>setOpen(!open)}><Trash2 size={16}/>{t('Recycle bin','回收站')}</button>
    {open&&<div className="workspace-section recycle-bin-content">
      <h2>{t('Recycle bin','回收站')}</h2><p>{t('Restore deleted projects and programs here. Original files and research history are retained; cancelled tasks stay stopped.','在这里恢复删除的项目和研究计划。原文件与研究历史保留，已停止的任务不会自动重启。')}</p>
      {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
      {data.isPending&&<p>{t('Loading…','读取中…')}</p>}
      {data.data?.programs.map(p=><article key={p.id}><div><strong>{p.name}</strong><small>{t('Program','研究计划')} · {p.projectCount} {t('projects','个项目')}</small></div><button className="button button-secondary" disabled={!!busy} onClick={()=>void restore('program',p.id)} aria-label={t(`Restore ${p.name}`,`恢复 ${p.name}`)}><RotateCcw size={15}/>{t('Restore all','一并恢复')}</button></article>)}
      {data.data?.projects.map(p=><article key={p.id}><div><strong>{p.name}</strong><small>{p.programName}{p.parentDeleted?` · ${t('Restore its program first','请先恢复所属研究计划')}`:''}</small></div><button className="button button-secondary" disabled={!!busy||p.parentDeleted} onClick={()=>void restore('project',p.id)} aria-label={t(`Restore ${p.name}`,`恢复 ${p.name}`)}><RotateCcw size={15}/>{t('Restore','恢复')}</button></article>)}
      {data.data&&!data.data.projects.length&&!data.data.programs.length&&<p>{t('Recycle bin is empty.','回收站为空。')}</p>}
    </div>}
  </section>;
}
