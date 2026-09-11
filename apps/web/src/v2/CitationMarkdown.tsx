import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {ChatCitation} from './research-chat-api';
import {useTranslation} from './localization';
type Node={type:string;value?:string;url?:string;children?:Node[]};
const identity=(c:ChatCitation)=>c.documentId||c.doi||c.title||c.url;
export function citationLabel(c:ChatCitation,citations:ChatCitation[],t:(en:string,zh:string)=>string){
  const category=(c:ChatCitation)=>['project-result','project-structure'].includes(c.kind)?c.kind:'paper';
  const result=c.kind==='project-result',keys=[...new Set(citations.filter(s=>category(s)===category(c)).map(identity))],number=keys.indexOf(identity(c))+1;
  if(c.kind==='project-structure')return t(`Structure record ${number}`,`结构记录 ${number}`);
  if(result)return t(`Project result ${number} · v${c.resultVersion}`,`项目结果 ${number} · 版本 ${c.resultVersion}`);
  return t(`Paper ${number}`,`文献 ${number}`)+(c.pageNumber?t(` · p.${c.pageNumber}`,` · 第 ${c.pageNumber} 页`):c.kind==='abstract'?t(' · abstract',' · 摘要'):'');
}
export function linkCitationNodes(tree:Node,citations:ChatCitation[]){
  const known=new Set(citations.map(c=>c.id));
  const visit=(node:Node)=>{
    if(!node.children||['link','code','inlineCode'].includes(node.type))return;
    if(node.type==='paragraph'&&/^(原文摘录|Original excerpt)[：:]/.test(node.children[0]?.value||''))return;
    node.children=node.children.flatMap(child=>{
      if(child.type!=='text'){visit(child);return [child];}
      const value=child.value||'',parts:Node[]=[];let start=0;
      for(const match of value.matchAll(/(?:\[(S\d+)\]|\b(S\d+)\b)(?:\s*[（(]p\.?\s*\d+[)）])?/g)){
        const id=match[1]||match[2];if(!known.has(id))continue;
        if(match[2]&&/(?:\b(?:Fig(?:ure)?\.?|Table|Scheme|Equation|Eq\.?)|图|表|式)\s*$/i.test(value.slice(0,match.index)))continue;
        if(match.index!>start)parts.push({type:'text',value:value.slice(start,match.index)});
        parts.push({type:'link',url:`#source-${id}`,children:[{type:'text',value:id}]});start=match.index!+match[0].length;
      }
      if(!parts.length)return [child];if(start<value.length)parts.push({type:'text',value:value.slice(start)});return parts;
    });
  };visit(tree);
}
export function CitationMarkdown({text,citations=[],onPreview}:{text:string;citations?:ChatCitation[];onPreview?:(source:ChatCitation)=>void}){
  const {t}=useTranslation();const citationsPlugin=()=> (tree:unknown)=>linkCitationNodes(tree as Node,citations);
  return <ReactMarkdown remarkPlugins={[remarkGfm,citationsPlugin]} components={{a:({href,children})=>{
    const c=citations.find(c=>href===`#source-${c.id}`);
    return c?<button type="button" className="chat-citation" title={`${c.title}${c.pageNumber?` · p.${c.pageNumber}`:''}`} onClick={()=>onPreview?.(c)}>{citationLabel(c,citations,t)}</button>:<a href={href} target="_blank" rel="noreferrer">{children}</a>;
  },img:({alt})=><span>{alt}</span>,table:({children})=><div className="chat-table-scroll"><table>{children}</table></div>}}>{text}</ReactMarkdown>;
}
