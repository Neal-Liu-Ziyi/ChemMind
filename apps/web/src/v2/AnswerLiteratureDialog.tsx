import {useQuery} from '@tanstack/react-query';
import {createPortal} from 'react-dom';
import {researchChatApi} from './research-chat-api';
import {LiteratureAcquisitionPanel} from './LiteratureAcquisitionPanel';
import {DialogShell} from './LiteratureWorkspace';
import {useTranslation} from './localization';
export function AnswerLiteratureDialog({projectId,answerId,onSelect,onClose}:{projectId:string;answerId:string;onSelect:(id:string)=>void;onClose:()=>void}){
  const {t}=useTranslation();
  const report=useQuery({queryKey:['answer-literature',projectId,answerId],queryFn:()=>researchChatApi.literatureReport(projectId,answerId),refetchInterval:5000});
  return createPortal(<DialogShell title={t('Answer citations and retrieval record','回答引用与检索记录')} kicker={t('Research history','调研记录')} onClose={onClose} wide>
    {report.isPending&&<p>{t('Loading…','正在读取…')}</p>}
    {report.isError&&<p role="alert">{report.error.message}</p>}
    {report.data&&<LiteratureAcquisitionPanel report={report.data} onSelect={onSelect}/>}
  </DialogShell>,document.body);
}
