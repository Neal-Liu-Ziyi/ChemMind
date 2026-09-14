import crypto from 'node:crypto';
export const structureHash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
export const STRUCTURE_PROFILE={adapter:'docling-blocks-v1',parser:'docling',parserVersion:'2.126.0',modelsVersion:'4.0.2',device:'auto',devicePolicy:'cuda-mps-cpu-v1',nativeVisibility:'native-clip-visibility-v2',ocr:false,formula:false,table:true,pictureDescription:false,remoteServices:false};
export function validateVisibilityRepairs(repairs,pageGeometry){
  if(!Array.isArray(repairs)||repairs.length>200)throw new Error('Invalid native visibility receipts');
  const seen=new Set(),box=v=>Array.isArray(v)&&v.length===4&&v.every(Number.isFinite)&&v[0]<=v[2]&&v[1]<=v[3];
  for(const r of repairs){
    const page=pageGeometry.find(p=>p.pageNumber===r.pageNumber),image=r.pageRendering;
    if(!page||seen.has(r.pageNumber)||r.policy!==STRUCTURE_PROFILE.nativeVisibility||r.state!=='verified'||r.renderScale!==2||!image||!/^[a-f0-9]{64}$/.test(image.sha256)||JSON.stringify(image.size)!==JSON.stringify([page.width,page.height])||image.rotation!==page.rotation||JSON.stringify(image.cropBox)!==JSON.stringify(page.cropBox)||!Array.isArray(image.pixels)||image.pixels.length!==2||!image.pixels.every(v=>Number.isInteger(v)&&v>0)||!Array.isArray(r.removed)||!r.removed.length||r.removed.length>200000)throw new Error('Invalid native visibility receipt');
    seen.add(r.pageNumber);
    for(const e of r.removed){
      const b=e.bounds,c=e.clipEnclosure;
      if(!Number.isInteger(e.objectOrdinal)||e.objectOrdinal<0||!Number.isInteger(e.level)||e.level<1||!Number.isInteger(e.clipLevel)||e.clipLevel<0||e.clipLevel>e.level||!box(b)||!box(c)||!(b[2]<c[0]-1||b[0]>c[2]+1||b[3]<c[1]-1||b[1]>c[3]+1))throw new Error('Native visibility receipt does not prove disjoint bounds');
    }
  }
  return repairs;
}
const kinds={title:'section',section_header:'section',text:'paragraph',paragraph:'paragraph',list_item:'list_item',caption:'caption',footnote:'footnote',picture:'figure',table:'table',formula:'equation',reference:'reference_entry',page_header:'page_furniture',page_footer:'page_furniture'};
export function doclingLocator(prov,pages){
  const page=pages[String(prov.page_no)],box=prov.bbox;
  if(!page||!box||!Number.isInteger(prov.page_no))throw new Error('Missing page geometry');
  const {width,height}=page.size||{};
  if(!(width>0&&height>0))throw new Error('Invalid page geometry');
  const bottom=box.coord_origin==='BOTTOMLEFT';
  if(!bottom&&box.coord_origin!=='TOPLEFT')throw new Error('Unknown coordinate origin');
  const raw=[box.l/width,(bottom?height-box.t:box.t)/height,box.r/width,(bottom?height-box.b:box.b)/height];
  if(raw.some(n=>!Number.isFinite(n)||n<-.02||n>1.02)||raw[0]>raw[2]||raw[1]>raw[3])throw new Error('Invalid source region');
  return {pageNumber:prov.page_no,coordinateFrame:'display-top-left-normalized-v1',bbox:raw.map(n=>Math.min(1,Math.max(0,n))),evidenceKind:'region',native:prov};
}
export function normalizeDocling(document,{extractionId,documentId,sourceHash,assets=[],pageGeometry=[],formulaEnrichment=true,nativeVisibilityRepairs=[]}){
  validateVisibilityRepairs(nativeVisibilityRepairs,pageGeometry);
  const items=[...(document.texts||[]),...(document.pictures||[]),...(document.tables||[]),...(document.groups||[])];
  if(items.length>20000)throw new Error('Too many document objects');
  const byRef=new Map(items.map(item=>[item.self_ref,item]));
  if(byRef.size!==items.length||items.some(item=>!/^#\/(texts|pictures|tables|groups)\/\d+$/.test(item.self_ref)))throw new Error('Invalid or duplicate document object reference');
  const ids=new Map(items.map(item=>[item.self_ref,`${extractionId}-B-${structureHash(item.self_ref).slice(0,16)}`]));
  const ordered=[],seen=new Set(),visiting=new Set();
  const visit=item=>{if(!item)return;if(visiting.has(item.self_ref))throw new Error('Document hierarchy cycle');if(seen.has(item.self_ref))return;visiting.add(item.self_ref);seen.add(item.self_ref);if(byRef.has(item.self_ref))ordered.push(item);for(const child of item.children||[])visit(byRef.get(child.$ref));visiting.delete(item.self_ref);};
  visit(document.body);visit(document.furniture);for(const item of items)visit(item);
  const issues=[],blocks=[],links=[];
  const issue=(code,blockId,detail)=>issues.push({code,blockId,detail,suggestedAction:['suspect-symbols','low-text-page'].includes(code)?'ocr-review':code==='table-structure-missing'?'mineru-review':'visual-review'});
  const labelPattern=/\b(Scheme|Fig(?:ure)?\.?|Table|Eq(?:uation)?\.?)\s*\(?([0-9]+[a-z]?)\)?/gi;
  const labelKey=(type,n)=>`${/^fig/i.test(type)?'figure':/^eq/i.test(type)?'equation':type.toLowerCase()}:${n.toLowerCase()}`;
  for(const [ordinal,item] of ordered.entries()){
    const id=ids.get(item.self_ref),kind=kinds[item.label]||(item.children?'section':'unclassified');
    const path=[],parents=new Set([item.self_ref]);let parent=byRef.get(item.parent?.$ref);
    while(parent){if(parents.has(parent.self_ref))throw new Error('Parent hierarchy cycle');parents.add(parent.self_ref);if(['section_header','title'].includes(parent.label))path.unshift(parent.text);parent=byRef.get(parent.parent?.$ref);}
    const locators=[];
    for(const prov of item.prov||[])try{
      const geometry=pageGeometry.find(page=>page.pageNumber===prov.page_no);
      if(geometry?.rotation)throw new Error('Rotated-page coordinate adapter requires validation');
      locators.push({...doclingLocator(prov,document.pages||{}),documentId,extractionId,sourceHash});
    }catch{issue('invalid-location',id,'Source region could not be normalized');}
    if(!locators.length&&kind!=='section')issue('missing-location',id,'No reliable original-page region');
    const text=String(item.orig??item.text??'');
    const clean=text.replaceAll('\u0000','');
    const annotations=[];
    if(kind==='equation'){
      if(formulaEnrichment)annotations.push({id:`${id}-A-formula`,kind:'latex-transcription',origin:'model',reviewStatus:'unreviewed',payload:{latex:String(item.text||'')},sourceRefs:[item.self_ref]});
      else issue('formula-transcription-deferred',id,'Formula region retained; model transcription deferred. Consult the original image.');
    }
    if(kind==='table'){
      const cells=item.data?.table_cells||[];
      annotations.push({id:`${id}-A-table`,kind:'table-structure',origin:'parser',reviewStatus:'unreviewed',payload:{...item.data,table_cells:cells.map((cell,i)=>{
        let cellLocators=[];
        if(cell.bbox&&locators.length===1)try{cellLocators=[{...doclingLocator({...item.prov[0],bbox:cell.bbox},document.pages),documentId,extractionId,sourceHash}];}catch{/* Keep native cell geometry as unverified. */}
        return {...cell,cellId:`${id}-C-${i}`,locators:cellLocators};
      })},sourceRefs:[item.self_ref]});
      if(!cells.length)issue('table-structure-missing',id,'Table has no recovered cell structure');
    }
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]|\b(?:95|Temperature)\s*\(?\s*8\s*C\b/i.test(text+JSON.stringify(item.data||{})))issue('suspect-symbols',id,'Control characters or suspicious temperature-symbol extraction');
    if(['figure','table','equation'].includes(kind)&&!assets.some(asset=>asset.sourceRef===item.self_ref))issue('missing-asset',id,'Original region image unavailable');
    if(kind==='figure'&&!item.captions?.length)issue('missing-caption',id,'Figure has no resolved caption; do not infer from nearby prose');
    for(const repair of nativeVisibilityRepairs.filter(r=>locators.some(l=>l.pageNumber===r.pageNumber)))annotations.push({id:`${id}-A-visibility-${repair.pageNumber}`,kind:'native-text-visibility',origin:'parser',reviewStatus:'unreviewed',payload:{policy:repair.policy,pageNumber:repair.pageNumber,removedObjects:repair.removed.length,renderSha256:repair.pageRendering.sha256},sourceRefs:[item.self_ref]});
    blocks.push({id,sourceRef:item.self_ref,ordinal,kind,parentId:ids.get(item.parent?.$ref)||null,sectionPath:path,content:{text:kind==='equation'?'':clean,nativeLabel:item.label,assets:assets.filter(a=>a.sourceRef===item.self_ref)},locators,annotations});
  }
  const blockById=new Map(blocks.map(b=>[b.id,b])),labelTargets=new Map();
  const link=(from,to,relation,mention=null,candidates=[])=>links.push({id:`${extractionId}-L-${links.length}`,fromBlockId:from,toBlockId:to,relation,status:to?'resolved':candidates.length?'ambiguous':'unresolved',mention,candidates});
  for(const item of ordered){const target=ids.get(item.self_ref);for(const caption of item.captions||[]){const from=ids.get(caption.$ref);if(!from){issue('missing-link-target',target,'Caption reference does not resolve');continue;}link(from,target,'caption_of');const source=byRef.get(caption.$ref);for(const match of String(source.text||'').matchAll(labelPattern)){const key=labelKey(match[1],match[2]);labelTargets.set(key,[...new Set([...(labelTargets.get(key)||[]),target])]);if(/^scheme/i.test(match[1]))blockById.get(target).kind='scheme';}}
    for(const note of item.footnotes||[]){const from=ids.get(note.$ref);if(from)link(from,target,'note_for');else issue('missing-link-target',target,'Footnote reference does not resolve');}
  }
  for(const block of blocks.filter(b=>['paragraph','caption'].includes(b.kind)))for(const match of block.content.text.matchAll(labelPattern)){const targets=labelTargets.get(labelKey(match[1],match[2]))||[];link(block.id,targets.length===1?targets[0]:null,'references',match[0],targets.length===1?[]:targets);}
  for(const [number,page] of Object.entries(document.pages||{})){
    const count=blocks.filter(b=>b.locators.some(l=>l.pageNumber===Number(number))&&['paragraph','caption','footnote'].includes(b.kind)).reduce((sum,b)=>sum+b.content.text.length,0);
    if(count<100)issue('low-text-page',null,`Page ${number}: only ${count} recovered text characters`);
  }
  return {version:1,documentId,extractionId,sourceHash,pages:document.pages,pageGeometry,nativeVisibilityRepairs,blocks:blocks.map(b=>({...b,contentHash:structureHash(b)})),links,issues,summary:{pages:Object.keys(document.pages||{}).length,blocks:blocks.length,tables:blocks.filter(b=>b.kind==='table').length,figures:blocks.filter(b=>['figure','scheme'].includes(b.kind)).length,equations:blocks.filter(b=>b.kind==='equation').length,issues:issues.length,nativeVisibility:{policy:STRUCTURE_PROFILE.nativeVisibility,repairedPages:nativeVisibilityRepairs.length,removedObjects:nativeVisibilityRepairs.reduce((n,r)=>n+r.removed.length,0)}},qualityState:issues.length?'needs-review':'structured-unreviewed'};
}
