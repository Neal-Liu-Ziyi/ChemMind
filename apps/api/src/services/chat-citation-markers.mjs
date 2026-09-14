import {fromMarkdown} from 'mdast-util-from-markdown';

// Match the renderer's evidence-bearing text nodes. Code spans/blocks and
// existing links are literal content, not current-turn source references.
export function answerCitationIds(answer){
 const found=[];
 const visit=node=>{
  if(['code','inlineCode','link','linkReference','definition','image','imageReference','html'].includes(node.type))return;
  if(node.type==='text')for(const match of node.value.matchAll(/\[(S\d+)\]/g))found.push(match[1]);
  for(const child of node.children||[])visit(child);
 };
 visit(fromMarkdown(String(answer||'')));return [...new Set(found)];
}
