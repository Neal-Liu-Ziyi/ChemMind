import {query} from '../repositories/database.mjs';
import {getProjectLiterature} from './literature-service.mjs';

const normalTitle=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function normalizeDoi(value) {
  const stripped=String(value||'').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'');
  try{return decodeURIComponent(stripped).toLowerCase();}catch{return stripped.toLowerCase();}
}
export function citationDocumentId(source) {
  if(source.documentId)return source.documentId;
  const key=/^(.+):p\d+$/.exec(source.key||'');if(key)return key[1];
  const url=/\/literature\/([^/]+)\/file(?:[?#]|$)/.exec(source.url||'');
  try{return url?decodeURIComponent(url[1]):null;}catch{return null;}
}
export function groupChatCitations(citations=[],documents=[]) {
  const groups=new Map();
  for(const source of citations){
    if(source.kind==='project-structure'){
      const identity=`project-structure:${source.componentId}:${source.encodingId}`;
      if(!groups.has(identity))groups.set(identity,{id:identity,title:source.title,kind:'project-structure',documentId:null,doi:null,citations:[],pages:[]});
      if(!groups.get(identity).citations.some(c=>c.id===source.id))groups.get(identity).citations.push(source);continue;
    }
    if(source.kind==='project-result'){
      const identity=`project-result:${source.resultId}:${source.resultVersion}`;
      if(!groups.has(identity))groups.set(identity,{id:identity,title:source.title,kind:'project-result',documentId:null,doi:null,citations:[],pages:[]});
      if(!groups.get(identity).citations.some(c=>c.id===source.id))groups.get(identity).citations.push(source);continue;
    }
    const documentId=citationDocumentId(source);
    const doi=normalizeDoi(source.doi||(String(source.url||'').match(/^https?:\/\/doi\.org\/(.+?)(?:#|$)/i)||[])[1]);
    const doc=documents.find(d=>d.id===documentId||(doi&&normalizeDoi(d.doi)===doi));
    const title=normalTitle(source.title);
    // Only resolve a title against a unique local document when no persistent identity exists.
    const titleMatches=!doc&&!documentId&&!doi?documents.filter(d=>normalTitle(d.title)===title):[];
    const linked=doc||(titleMatches.length===1?titleMatches[0]:null);
    const identity=linked?.id||documentId||(doi?`doi:${doi}`:title?`title:${title}`:`url:${source.url||source.id}`);
    if(!groups.has(identity))groups.set(identity,{id:identity,title:linked?.title||source.title,documentId:linked?.id||documentId,doi:linked?.doi||doi||null,citations:[],pages:[]});
    const group=groups.get(identity);
    if(!group.citations.some(c=>c.id===source.id))group.citations.push(source);
    if(source.kind==='full-text'&&Number.isInteger(source.pageNumber)&&!group.pages.includes(source.pageNumber))group.pages.push(source.pageNumber);
  }
  const rows=[...groups.values()].map(g=>({...g,pages:g.pages.sort((a,b)=>a-b),citations:g.citations.sort((a,b)=>(a.pageNumber||Infinity)-(b.pageNumber||Infinity))}));
  const papers=rows.filter(g=>!['project-result','project-structure'].includes(g.kind)),resultReferences=rows.filter(g=>g.kind==='project-result').length,structureReferences=rows.filter(g=>g.kind==='project-structure').length;
  return {groups:rows,summary:{papers:papers.length,pageReferences:papers.reduce((n,g)=>n+g.pages.length,0),otherReferences:papers.reduce((n,g)=>n+g.citations.filter(c=>c.kind!=='full-text'||!Number.isInteger(c.pageNumber)).length,0),...(resultReferences?{resultReferences}:{}),...(structureReferences?{structureReferences}:{})}};
}
export function decorateChatResult(result,documents=[]) {
  if(!result)return result;
  const {groups,summary}=groupChatCitations(result.citations||[],documents);
  return {...result,citationGroups:groups,citationSummary:summary};
}
export function buildLiteratureReport(job,documents) {
  if(!job)return {job:null,documents:[],acquisition:[],historyAvailable:false};
  const result=job.result||{};
  const grouped=groupChatCitations(result.citations||[],documents);
  const receiptIds=new Set((result.acquisitionReceipts||[]).map(r=>r.documentId));
  const useProgress=['queued','running','failed','cancelled','awaiting-budget'].includes(job.state)&&Array.isArray(job.progress?.literatureAcquisition);
  const storedAcquisition=(useProgress?job.progress.literatureAcquisition:result.literatureAcquisition)||job.progress?.literatureAcquisition||[];
  const acquisition=(Array.isArray(storedAcquisition)?storedAcquisition:[]).filter(record=>record&&typeof record==='object').map(record=>({...record,events:Array.isArray(record.events)?record.events.filter(event=>event&&typeof event==='object'):[]}));
  const knownDocumentIds=new Set([...receiptIds,...acquisition.map(r=>r.documentId).filter(Boolean)]);
  const rows=documents.filter(d=>d.linkedToProject!==false).map(doc=>{
    const group=grouped.groups.find(g=>g.documentId===doc.id||(g.doi&&normalizeDoi(g.doi)===normalizeDoi(doc.doi)));
    const record=acquisition.find(r=>r.documentId===doc.id||(r.doi&&normalizeDoi(r.doi)===normalizeDoi(doc.doi)));
    return {documentId:doc.id,cited:!!group,pages:group?.pages||[],acquiredForAnswer:knownDocumentIds.has(doc.id),status:group?'cited':knownDocumentIds.has(doc.id)?'acquired-not-cited':'not-cited',acquisitionStatus:record?.status||(receiptIds.has(doc.id)?'acquired':null),reasonCode:record?.reasonCode||null};
  });
  const counts=(useProgress?job.progress:result.statistics)||job.progress||{};
  return {job:{id:job.id,sessionId:job.session_id||job.sessionId,message:job.message,state:job.state,statistics:{mode:job.source_mode==='imported'||job.progress?.analysisStage||result.analysisNotebook?'imported':counts.mode,candidates:counts.candidates,acquired:counts.acquired,pages:counts.pages}},documents:rows,acquisition,historyAvailable:Array.isArray(result.literatureAcquisition)||Array.isArray(job.progress?.literatureAcquisition),citationGroups:grouped.groups,citationSummary:grouped.summary};
}
export async function getChatLiteratureReport(projectId,jobId=null) {
  const library=await getProjectLiterature(projectId);
  const list=await query(`SELECT id,session_id,message,state,created_at FROM research_chat_jobs WHERE project_id=$1
    AND (result->>'kind'='research' OR jsonb_array_length(COALESCE(result->'citations','[]'::jsonb))>0 OR chat_purpose='research' OR progress ? 'literatureAcquisition')
    ORDER BY sequence DESC LIMIT 100`,[projectId]);
  const selectedId=jobId||list.rows[0]?.id;
  const row=selectedId?(await query('SELECT * FROM research_chat_jobs WHERE project_id=$1 AND id=$2',[projectId,selectedId])).rows[0]:null;
  if(jobId&&!row)throw new Error('Research answer not found in this project');
  const jobs=list.rows.map(j=>({id:j.id,message:j.message,createdAt:j.created_at.toISOString(),state:j.state}));
  if(row&&!jobs.some(j=>j.id===row.id))jobs.unshift({id:row.id,message:row.message,createdAt:row.created_at.toISOString(),state:row.state});
  return {...buildLiteratureReport(row,library.documents),jobs};
}
