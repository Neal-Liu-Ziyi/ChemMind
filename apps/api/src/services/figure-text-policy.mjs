// Keep exact parser representations; only change how visual labels are grouped.
export const FIGURE_TEXT_POLICY='contained-figure-labels-v1';
const valid=l=>Number.isInteger(l?.pageNumber)&&l.pageNumber>0&&Array.isArray(l.bbox)&&l.bbox.length===4&&l.bbox.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&l.bbox[0]<l.bbox[2]&&l.bbox[1]<l.bbox[3];
const area=b=>(b[2]-b[0])*(b[3]-b[1]);
const coverage=(text,visual)=>{
 if(!valid(text)||!valid(visual)||text.pageNumber!==visual.pageNumber)return 0;
 const a=text.bbox,b=visual.bbox;
 return Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]))/area(a);
};
// Parser image crops may shave off the outer edge of an axis label (about 2 pt).
const withMargin=l=>({...l,bbox:l.bbox.map((v,i)=>Math.max(0,Math.min(1,v+(i<2?-.003:.003))))});
export function groupFigureLabels(blocks){
 const figures=blocks.filter(b=>['figure','scheme'].includes(b.kind)&&b.locators?.length&&b.locators.every(valid)&&b.locators.every(l=>area(l.bbox)<=.65));
 const protectedObjects=blocks.filter(b=>['table','equation'].includes(b.kind));
 const owners=new Map(),ambiguous=new Set();
 for(const block of blocks){
  const text=String(block.content?.text||'').trim(),locators=block.locators||[];
  // Long paragraphs, captions and missing/invalid geometry are not relabelled.
  // A numeric threshold alone must never remove scientific measurements.
  if(!['paragraph','list_item','unclassified'].includes(block.kind)||!text||text.length>180||!locators.length||!locators.every(valid))continue;
  if(protectedObjects.some(b=>locators.some(l=>(b.locators||[]).some(v=>coverage(l,v)>=.5))))continue;
  const matches=figures.filter(fig=>locators.every(l=>fig.locators.some(v=>coverage(l,withMargin(v))>=.95&&area(l.bbox)<=area(v.bbox)*.5)));
  if(matches.length===1)owners.set(block.id,matches[0].id);
  else if(matches.length>1)ambiguous.add(block.id);
 }
 return {owners,ambiguous};
}
