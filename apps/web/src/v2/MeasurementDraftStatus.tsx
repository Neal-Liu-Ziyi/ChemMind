import {useTranslation} from './localization';
export function MeasurementDraftStatus({draft}:{draft:{status:string;error:string;retry:()=>Promise<void>;loadLatest:()=>Promise<void>}}){
 const {t}=useTranslation();
 return <div className="measurement-draft-status">
  <p role="status">{({empty:t('No pending input draft.','暂无待保存输入草稿。'),loading:t('Reading saved inputs…','正在读取已保存输入……'),saving:t('Saving input draft…','正在保存输入草稿……'),pending:t('Edits are waiting to be saved.','修改待保存。'),saved:t('Input draft saved; this does not record a measurement.','输入草稿已保存，尚不代表登记实测结果。'),restored:t('Saved inputs restored. Review and confirm again before recording results.','已恢复保存的输入；登记前请重新核对并确认。'),error:t('Input draft was not saved. Your edits remain on this page.','输入草稿未保存，修改仍保留在本页。')} as Record<string,string>)[draft.status]}</p>
  {draft.error&&<><p role="alert">{draft.error}</p><button type="button" onClick={()=>void draft.retry()}>{t('Retry saving draft','重试保存草稿')}</button><button type="button" onClick={()=>void draft.loadLatest()}>{t('Replace page inputs with the latest saved draft','用最新草稿替换本页输入')}</button></>}
 </div>;
}
