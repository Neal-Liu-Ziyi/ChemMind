import {renderToStaticMarkup} from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export interface ProjectResearchReport {
  title: string; filename: string; language: 'zh' | 'en'; markdown: string;
  figures: Array<{title: string; svg: string}>; recordCount: number;
}

export function researchReportHtml(report: ProjectResearchReport) {
  return '<!doctype html>' + renderToStaticMarkup(<html lang={report.language}>
    <head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>{report.title}</title>
      <style>{'body{max-width:1000px;margin:32px auto;padding:0 24px;font:16px/1.75 system-ui;color:#17211d;overflow-wrap:anywhere}h1{font-size:28px}h2{font-size:22px;border-bottom:1px solid #d4dad6;padding-top:20px}h3{font-size:18px}a{color:#05634d}blockquote{border-left:3px solid #b8c9be;margin:16px 0;padding-left:16px}table{border-collapse:collapse;width:100%;font:inherit}td,th{border:1px solid #ccd6d0;padding:8px;text-align:left}pre{white-space:pre-wrap}.table{overflow-x:auto}.figures{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;border:1px solid #d4dad6;padding:12px;width:280px;break-inside:avoid}img{width:100%;max-height:240px;object-fit:contain}figcaption{font-size:14px}@media print{body{margin:0;font-size:11pt}h2,h3{break-after:avoid}.table{overflow:visible}figure{width:220px}}'}</style>
    </head><body>
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{
        a: ({href, children}) => <a href={href?.startsWith('/') && !href.startsWith('//') ? new URL(href, location.origin).href : href} rel="noreferrer">{children}</a>,
        img: ({alt}) => <span>{alt}</span>,
        table: ({children}) => <div className="table"><table>{children}</table></div>,
      }}>{report.markdown}</ReactMarkdown>
      {!!report.figures.length && <><h2>{report.language === 'en' ? 'Saved structure diagrams' : '已保存结构图'}</h2><div className="figures">{report.figures.map((figure, index) => <figure key={index}><img alt={figure.title} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(figure.svg)}`}/><figcaption>{figure.title}</figcaption></figure>)}</div></>}
    </body>
  </html>);
}

export async function downloadProjectResearchReport(projectId: string, language: 'zh' | 'en', format: 'html' | 'markdown') {
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/research-report?language=${language}`);
  const report = await response.json();
  if (!response.ok) throw new Error(report.error || 'Could not export research summary');
  const content = format === 'html' ? researchReportHtml(report) : report.markdown;
  const blob = URL.createObjectURL(new Blob([content], {type: format === 'html' ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = blob;
  link.download = `${report.filename}.${format === 'html' ? 'html' : 'md'}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(blob), 1000);
}
