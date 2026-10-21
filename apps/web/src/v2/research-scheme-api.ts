export interface ResearchSchemeOutput {
  id: string;
  version: number;
  status: string;
  summary: string;
  scopeCurrent: boolean;
}

const base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/research-schemes`;

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}

export function getResearchSchemeOutput(projectId: string) {
  return read<{scheme: ResearchSchemeOutput | null}>(base(projectId));
}

export async function downloadResearchSchemeReport(projectId: string, schemeId: string, version: number, format: 'html' | 'markdown' | 'xlsx') {
  if (format === 'xlsx') {
    const response = await fetch(`${base(projectId)}/${encodeURIComponent(schemeId)}/workbook`);
    if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Excel download failed'); }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url; link.download = `experiment-plan-v${version}.xlsx`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const report = await read<{html: string; markdown: string}>(`${base(projectId)}/${encodeURIComponent(schemeId)}/report`);
  const blob = URL.createObjectURL(new Blob([report[format]], {type: format === 'html' ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = blob;
  link.download = `research-scheme-v${version}.${format === 'html' ? 'html' : 'md'}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(blob), 1000);
}
