export const VISUAL_ASSOCIATION_VERSION='source-visual-associations-v1';
const pattern=/\b(Scheme|Fig(?:ure)?\.?|Table|Eq(?:uation)?\.?)\s*\(?([1-9]\d{0,2})([a-z])?\)?(?![\p{L}\d]|\.\d)/giu;
const key=(type,n)=>`${/^fig/i.test(type)?'figure':/^eq/i.test(type)?'equation':type.toLowerCase()}:${n}`;
const visualKinds=new Set(['figure','scheme','table','equation']);
const from=l=>l.fromBlockId||l.from_block_id,to=l=>l.toBlockId||l.to_block_id;
const valid=l=>Number.isInteger(l?.pageNumber)&&Array.isArray(l.bbox)&&l.bbox.length===4&&l.bbox.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&l.bbox[0]<l.bbox[2]&&l.bbox[1]<l.bbox[3];
function distance(caption,visual,type){
 let best=Infinity;
 for(const c of caption.locators||[])for(const v of visual.locators||[]){
  if(!valid(c)||!valid(v)||c.pageNumber!==v.pageNumber)continue;
  const a=c.bbox,b=v.bbox,overlap=Math.min(a[2],b[2])-Math.max(a[0],b[0]);
  if(overlap<=0||overlap/Math.min(a[2]-a[0],b[2]-b[0])<.7)continue;
  const below=a[1]-b[3],above=b[1]-a[3];
  // Do not associate overlapping regions or reach across a column/page.
  const gap=below>=0?below:above>=0?above:Infinity;
  if(gap>.06)continue;
  const preferred=type==='table'?above>=0:below>=0;
  best=Math.min(best,gap+(preferred?0:.025));
 }
 return best;
}
export function repairVisualAssociations(extraction){
 if(extraction.visualAssociations?.version===VISUAL_ASSOCIATION_VERSION)return extraction;
 const blocks=extraction.blocks||[],byId=new Map(blocks.map(b=>[b.id,b])),visuals=blocks.filter(b=>visualKinds.has(b.kind)),links=(extraction.links||[]).filter(l=>!['caption_of','references'].includes(l.relation));
 const resolutions=[],labels=new Map();
 for(const caption of blocks.filter(b=>b.kind==='caption')){
  const text=String(caption.content?.text||''),match=[...text.matchAll(pattern)].find(m=>m.index<8);
  const old=(extraction.links||[]).filter(l=>l.relation==='caption_of'&&from(l)===caption.id);
  if(!match){links.push(...old);continue;}
  const label=key(match[1],match[2]),type=label.split(':')[0];
  const candidates=visuals.filter(v=>v.kind===type||type==='scheme'&&v.kind==='figure').map(v=>({id:v.id,distance:distance(caption,v,type)})).filter(v=>Number.isFinite(v.distance)).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id));
  const unique=candidates.length&&(!candidates[1]||candidates[1].distance-candidates[0].distance>=.015);
  const previous=old.filter(l=>l.status==='resolved'&&byId.has(to(l))&&(byId.get(to(l)).kind===type||type==='scheme'&&byId.get(to(l)).kind==='figure'));
  // Retain explicit parser associations when geometry cannot adjudicate them,
  // but label their basis; ambiguous usable geometry never becomes a guess.
  const priorTarget=previous.length===1?byId.get(to(previous[0])):null;
  const cannotAdjudicate=priorTarget&&(!(caption.locators||[]).some(valid)||!(priorTarget.locators||[]).some(valid)||(caption.locators||[]).some(c=>valid(c)&&(priorTarget.locators||[]).some(v=>valid(v)&&c.pageNumber===v.pageNumber&&c.bbox[0]>=v.bbox[0]&&c.bbox[2]<=v.bbox[2]&&c.bbox[1]>=v.bbox[1]&&c.bbox[3]<=v.bbox[3])));
  const target=unique?candidates[0].id:!candidates.length&&cannotAdjudicate?priorTarget.id:null;
  const basis=unique?'page-geometry':target?'parser-unverified':'ambiguous-or-missing';
  links.push({id:`${caption.id}-visual-link`,fromBlockId:caption.id,toBlockId:target,relation:'caption_of',status:target?'resolved':candidates.length?'ambiguous':'unresolved',candidates:candidates.map(c=>c.id),basis});
  resolutions.push({captionId:caption.id,label,targetId:target,basis,changed:old.length!==1||to(old[0])!==target,candidates:candidates.map(c=>c.id)});
  if(!labels.has(label))labels.set(label,[]);labels.get(label).push({captionId:caption.id,targetId:target});
 }
 for(const block of blocks.filter(b=>['paragraph','caption','list_item'].includes(b.kind))){
  for(const m of String(block.content?.text||'').matchAll(pattern)){
   const label=key(m[1],m[2]),matches=labels.get(label)||[],targets=[...new Set(matches.map(m=>m.targetId).filter(Boolean))];
   const target=targets.length===1&&matches.every(m=>m.targetId===targets[0])?targets[0]:null;
   links.push({id:`${block.id}-visual-ref-${m.index}`,fromBlockId:block.id,toBlockId:target,relation:'references',status:target?'resolved':matches.length?'ambiguous':'unresolved',mention:m[0],label,panel:m[3]||null,candidates:targets,basis:'caption-number',startUtf16:m.index,endUtf16:m.index+m[0].length});
  }
 }
 return {...extraction,links,visualAssociations:{version:VISUAL_ASSOCIATION_VERSION,resolutions,changed:resolutions.filter(r=>r.changed).length,unresolved:resolutions.filter(r=>!r.targetId).length}};
}
export function visualReferencesForBlocks(extraction,blockIds){
 const byId=new Map(extraction.blocks.map(b=>[b.id,b])),ids=new Set(blockIds),references=[];
 for(const link of extraction.links||[]){
  if(link.relation!=='references'||!ids.has(from(link)))continue;
  const target=link.status==='resolved'?byId.get(to(link)):null;
  const captions=target?(extraction.links||[]).filter(l=>l.relation==='caption_of'&&l.status==='resolved'&&to(l)===target.id).map(l=>byId.get(from(l))).filter(Boolean):[];
  references.push({mention:link.mention,label:link.label,panel:link.panel||null,status:link.status,sourceBlockId:from(link),startUtf16:link.startUtf16,endUtf16:link.endUtf16,targetId:target?.id||null,kind:target?.kind||null,pages:target?[...new Set((target.locators||[]).map(l=>l.pageNumber))]:[],assets:target?.content?.assets||[],captions:captions.map(c=>({blockId:c.id,quote:c.content.text,pages:[...new Set((c.locators||[]).map(l=>l.pageNumber))]})),interpretation:'source-link-only-unreviewed'});
 }
 return references;
}
