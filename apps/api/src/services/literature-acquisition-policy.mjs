import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

export const MAX_ACQUISITION_BYTES=25*1024*1024;
export const normalizedPaperText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export const normalizePaperDoi=value=>String(value||'').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'').toLowerCase();
export const acquisitionKey=paper=>paper.doi?`doi:${normalizePaperDoi(paper.doi)}`:`title:${normalizedPaperText(paper.title)}`;
export function publicPaperUrl(value) {
  try {const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
export function acquisitionLinks(paper) {
  const candidates=[paper.fullTextUrl,paper.access?.pdfUrl,paper.access?.bestUrl,
    ...(paper.access?.locations||[]).flatMap(location=>[location.pdfUrl,location.bestUrl,location.landingUrl]),
    paper.landingUrl,paper.url,paper.doi?`https://doi.org/${normalizePaperDoi(paper.doi)}`:null];
  return [...new Set(candidates.map(publicPaperUrl).filter(Boolean))].slice(0,16);
}
export function identityMatches(paper,text) {
  const compact=normalizedPaperText(text),title=normalizedPaperText(paper.title);
  const doi=normalizePaperDoi(paper.doi);
  return (title.length>=20&&compact.includes(title))||!!(doi&&String(text).toLowerCase().includes(doi)&&
    (String(text).toLowerCase().indexOf(doi)<1800));
}
export async function acquiredPdfIdentity(bytes) {
  if(!bytes.length||bytes.length>MAX_ACQUISITION_BYTES||!bytes.subarray(0,1024).toString('latin1').includes('%PDF-'))throw new Error('请选择有效的 PDF 文件（不超过 25 MB）');
  const task=getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useWorkerFetch:false});
  try {
    const pdf=await task.promise;
    const page=await pdf.getPage(1),content=await page.getTextContent();
    return content.items.map(item=>item.str||'').join(' ');
  } finally {await task.destroy();}
}
export async function validateAcquiredPdf(bytes,paper,{confirmed=false}={}) {
  const text=await acquiredPdfIdentity(bytes);
  if(!identityMatches(paper,text)&&!confirmed)throw Object.assign(new Error('无法从 PDF 首页确认标题或 DOI；请核对后勾选“已确认是这篇论文”再导入。'),{code:'PAPER_IDENTITY_UNCONFIRMED'});
}
export function acquisitionCsv(rows) {
  const cell=value=>'"'+String(value??'').replace(/^[\s]*[=+@-]/,'\'$&').replaceAll('"','""')+'"';
  return '\uFEFF'+[['标题','DOI','获取状态','原因','论文网页','全文入口','Google Scholar','所有版本'],...rows.filter(r=>r.state!=='ready').map(r=>[
    r.candidate.title,r.candidate.doi,r.state,r.reason,r.candidate.url||r.candidate.landingUrl||'',r.links.join(' | '),
    `https://scholar.google.com/scholar?q=${encodeURIComponent(r.candidate.title)}`,
    r.candidate.scholar?.clusterId?`https://scholar.google.com/scholar?cluster=${encodeURIComponent(r.candidate.scholar.clusterId)}`:'',
  ])].map(row=>row.map(cell).join(',')).join('\r\n');
}
