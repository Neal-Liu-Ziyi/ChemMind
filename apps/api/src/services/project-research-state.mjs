import crypto from 'node:crypto';
import {query} from '../repositories/database.mjs';

export const normalizedQuery=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const paperKey=paper=>paper.doi?`doi:${String(paper.doi).replace(/^https?:\/\/doi.org\//i,'').toLowerCase()}`:`title:${normalizedQuery(paper.title)}`;
export function sameResearchPaper(left,right) {
  if(left.doi&&right.doi)return paperKey(left)===paperKey(right);
  if(/\.(?:s|suppl)\d+$/i.test(left.doi||right.doi||''))return false;
  return normalizedQuery(left.title)===normalizedQuery(right.title);
}
export const researchScope=fields=>crypto.createHash('sha256').update(JSON.stringify(['question','objective','objects','constraints'].map(key=>fields?.[key]?.value||''))).digest('hex');
export function publicResearchSummary(state) {
  if(!state)return undefined;
  return {scope:state.scope,mode:state.mode,coverage:state.coverage||[],newCandidates:state.newCandidates||0,knownCandidates:(state.papers||[]).length-(state.newCandidates||0),screenedNew:state.screenedNew||0,screenedReused:state.screenedReused||0,lastReview:state.notes?.at(-1)?.reason||null};
}
export async function loadProjectResearchState(projectId,beforeSequence) {
  const result=await query(`SELECT id,updated_at,progress,result FROM research_chat_jobs WHERE project_id=$1 AND sequence<$2
    AND (result->>'kind'='research' OR progress ? 'researchState' OR progress ? 'literatureAcquisition') ORDER BY sequence DESC LIMIT 50`,[projectId,beforeSequence]);
  const history=mergeResearchHistory(result.rows);
  const acquisitions=await query(`SELECT a.candidate,a.document_id,a.state,a.reason,a.updated_at,d.status AS document_status
    FROM literature_acquisition_tasks a LEFT JOIN literature_documents d ON d.id=a.document_id AND d.lifecycle_status='active'
    AND EXISTS(SELECT 1 FROM project_literature_links l WHERE l.document_id=d.id AND l.project_id=a.project_id)
    WHERE a.project_id=$1`,[projectId]);
  for(const item of acquisitions.rows){
    const previous=history.papers.find(p=>sameResearchPaper(p,item.candidate));
    const documentId=item.state==='ready'&&item.document_status!=='failed'&&item.document_status?item.document_id:null;
    const overlay={...previous,...item.candidate,acquisitionStage:item.state,...(documentId?{documentId,status:'acquired',reasonCode:'imported',retryAfter:null}:{}),updatedAt:item.updated_at};
    if(previous)Object.assign(previous,overlay);else history.papers.push(overlay);
  }
  return history;
}
export function mergeResearchHistory(rows) {
  const papers=new Map(),queries=new Map(),scopes=new Map();
  for(const row of rows){
    const state=row.progress?.researchState||row.result?.researchState;
    for(const item of state?.papers||[]){const key=paperKey(item);if(!papers.has(key)||Date.parse(item.updatedAt||0)>Date.parse(papers.get(key).updatedAt||0))papers.set(key,item);}
    for(const item of state?.queries||[]){const key=`${item.scope}:${normalizedQuery(item.query)}`;if(!queries.has(key))queries.set(key,item);}
    if(state?.scope&&!scopes.has(state.scope))scopes.set(state.scope,{coverage:state.coverage||[],notes:state.notes||[],trails:state.trails||[],updatedAt:row.updated_at,jobId:row.id});
    // Legacy observations are usable facts; missing screening decisions/sections
    // stay unknown and may be assessed once by the new workflow.
    for(const item of row.progress?.literatureAcquisition||row.result?.literatureAcquisition||[]){
      const key=paperKey(item);if(!papers.has(key))papers.set(key,{...item,key,scope:null,updatedAt:row.updated_at,readSections:[],readSources:[],screening:null});
    }
    for(const q of row.result?.searchExecution?.queries||[])if(!queries.has(`legacy:${normalizedQuery(q)}`))queries.set(`legacy:${normalizedQuery(q)}`,{query:q,scope:null,status:'completed',updatedAt:row.updated_at,jobId:row.id});
  }
  return {papers:[...papers.values()].slice(0,1000),queries:[...queries.values()].slice(0,500),scopes:Object.fromEntries(scopes)};
}
export function createProjectResearchState(history,fields,mode='extend',now=new Date().toISOString()) {
  const scope=researchScope(fields),papers=new Map(history.papers.map(p=>[paperKey(p),structuredClone(p)]));
  for(const paper of papers.values())if(paper.scope!==scope||['refresh','change-focus'].includes(mode)){paper.readSections=[];paper.readAttemptedSections=[];paper.readSources=[];}
  const queries=history.queries.filter(q=>q.scope===scope||q.scope===null);
  const queried=new Set(['refresh','change-focus'].includes(mode)?[]:queries.filter(q=>q.status==='completed').map(q=>normalizedQuery(q.query)));
  const coverage=history.scopes[scope]?.coverage||[];
  const state={version:1,scope,mode,papers,queries:[...queries],coverage:[...coverage],notes:[...(history.scopes[scope]?.notes||[])],trails:mode==='refresh'?[]:[...(history.scopes[scope]?.trails||[])],newCandidates:0,seenCandidates:0,screenedNew:0,screenedReused:0};
  const observed=new Set();
  return {
    state,queried,
    observe(candidate){const key=paperKey(candidate);const matches=[...papers.entries()].filter(([,p])=>sameResearchPaper(p,candidate));const previous=papers.get(key)||(matches.length===1?matches[0][1]:undefined);if(matches.length===1&&matches[0][0]!==key)papers.delete(matches[0][0]);if(!observed.has(key)){if(previous)state.seenCandidates++;else state.newCandidates++;observed.add(key);}const item={...previous,...candidate,key,scope:previous?.scope||null,updatedAt:previous?.updatedAt||now,readSections:previous?.readSections||[],readSources:previous?.readSources||[],screening:previous?.screening||null};papers.set(key,item);return item;},
    canReuseScreening(paper){return !['refresh','change-focus'].includes(mode)&&paper.scope===scope&&!!paper.screening;},
    retryDue(paper){if(['browser-queued','browser-running','importing','manual-needed'].includes(paper.acquisitionStage)&&!['retry-access','refresh'].includes(mode))return false;return mode==='retry-access'||mode==='refresh'||!paper.retryAfter||Date.parse(paper.retryAfter)<=Date.parse(now);},
    snapshot(){return {...state,papers:[...papers.values()].slice(-1000),queries:state.queries.slice(-500),notes:state.notes.slice(-40)};},
    context(){return {scope,mode,queries:state.queries.slice(-60),coverage:state.coverage,notes:state.notes.slice(-4),papers:[...papers.values()].slice(0,80).map(({key,title,doi,status,reasonCode,readSections,screening})=>({key,title,doi,status,reasonCode,readSections,screening:screening?{...screening,reason:screening.reason?.slice(0,200)}:null}))};},
  };
}

const headingPatterns={abstract:/^(?:abstract|摘要)\s*:?$/i,introduction:/^(?:introduction|引言|绪论)\s*:?$/i,conclusion:/^(?:conclusions?(?: and (?:outlook|perspectives))?|concluding remarks|结论)\s*:?$/i,methods:/^(?:materials (?:and|&) methods|experimental(?: section| procedure| methods)?|methodology|methods|modelling (?:and|&) experimental methods|实验方法|实验部分)\s*:?$/i,results:/^(?:results(?: and discussion)?|discussion(?: and results)?|结果|讨论|结果与讨论)\s*:?$/i};
export function sectionWindows(pages,sections,queries=[],maximum=12) {
  const windows=[];
  for(const page of pages){
    const body=page.textContent||'';
    const lines=body.split('\n');let offset=0;const headings=[];
    for(const line of lines){const heading=line.trim().replace(/^\d+(?:\.\d+)*[.)]?\s*/,'');if(heading.length<110)for(const [section,pattern] of Object.entries(headingPatterns))if(pattern.test(heading))headings.push({section,start:offset});offset+=line.length+1;}
    for(const section of sections){
      for(const found of headings.filter(h=>h.section===section)){
        const end=headings.find(h=>h.start>found.start)?.start||body.length;
        windows.push({pageNumber:page.pageNumber,section,start:found.start,end:Math.min(end,found.start+2800),text:body.slice(found.start,Math.min(end,found.start+2800))});
      }
    }
  }
  // Heading extraction is heuristic. Unknown layouts use query-centred excerpts,
  // explicitly labelled as excerpts rather than claiming a section was read.
  const missing=sections.filter(section=>!windows.some(w=>w.section===section));
  if(missing.length||sections.includes('full')){
    const terms=[...new Set(queries.flatMap(q=>normalizedQuery(q).split(' ')).filter(t=>t.length>3))];
    const ranked=pages.map(page=>{const lower=page.textContent.toLowerCase();const hits=terms.map(term=>lower.indexOf(term)).filter(i=>i>=0);return {page,hits,score:hits.length};}).sort((a,b)=>b.score-a.score);
    for(const {page,hits} of ranked.slice(0,Math.max(2,maximum-windows.length))){const start=Math.max(0,(hits[0]||0)-400),end=Math.min(page.textContent.length,start+2800);windows.push({pageNumber:page.pageNumber,section:'excerpt',start,end,text:page.textContent.slice(start,end)});}
  }
  const unique=new Map();for(const window of windows)if(window.text.trim())unique.set(`${window.pageNumber}:${window.start}:${window.end}`,window);
  return [...unique.values()].slice(0,maximum);
}

export async function loadProjectDocumentText(projectId,documentId) {
  const result=await query(`SELECT p.page_number AS "pageNumber",COALESCE(NULLIF(p.text_content,''),ocr.text_content,'') AS "textContent"
    FROM literature_pages p JOIN literature_documents d ON d.id=p.document_id
    JOIN project_literature_links link ON link.project_id=$1 AND link.document_id=d.id
    JOIN projects project ON project.id=link.project_id AND project.program_id=d.program_id
    LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id=p.document_id AND ocr.page_number=p.page_number
    WHERE d.id=$2 AND d.lifecycle_status='active' AND (d.status='ready' OR (d.status='ocr-required' AND ocr.id IS NOT NULL))
    ORDER BY p.page_number LIMIT 200`,[projectId,documentId]);
  return result.rows;
}
