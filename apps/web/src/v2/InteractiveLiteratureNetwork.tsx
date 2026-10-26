import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import type {Core,ElementDefinition,StylesheetJson,EdgeSingular,NodeSingular} from 'cytoscape';
import {useTranslation} from './localization';
import {spreadNetworkLayout,type LayoutPoint} from './network-layout';
import {networkPalettes,paletteColor,type NetworkPalette} from './network-palettes';

export interface InteractiveNetworkHandle {exportSvg:()=>string;exportLayout:()=>string;clearSelection:()=>void}
const tags=new Set(['svg','desc','metadata','rect','defs','linearGradient','stop','g','path','title','circle','text','tspan']);
const attributes=new Set(['xmlns','width','height','viewBox','role','aria-labelledby','id','d','fill','fill-opacity','opacity','stroke','stroke-opacity','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin','x','y','x1','x2','y1','y2','cx','cy','r','offset','stop-color','gradientUnits','font-family','font-size','text-anchor','paint-order','transform','data-node-id','data-source','data-target','data-bend','data-gradient','data-leader','data-layout-spacing','data-layout-base-x','data-layout-base-y','data-palette','data-selected','data-viewport']);
// Only import inert, self-contained primitives from the server's SVG.
export function safeSvg(markup:string) {
  const document=new DOMParser().parseFromString(markup,'image/svg+xml');
  if(document.querySelector('parsererror')||document.documentElement.localName!=='svg')throw new Error('Invalid network SVG');
  const root=document.documentElement;
  for(const element of [root,...root.querySelectorAll('*')]){
    if(!tags.has(element.localName)||element.namespaceURI!=='http://www.w3.org/2000/svg'){element.remove();continue;}
    for(const attr of [...element.attributes])if(!attributes.has(attr.name)||(/url\s*\(/i.test(attr.value)&&!/^url\(#[a-zA-Z0-9_-]+\)$/.test(attr.value)))element.removeAttribute(attr.name);
  }
  return root as unknown as SVGSVGElement;
}
const numeric=(element:Element,key:string)=>Number(element.getAttribute(key)||0);

function exportPositions(markup:string,cy:Core,appearance=false) {
  const root=safeSvg(markup),positions=new Map(cy.nodes().map(node=>[node.id(),node.position()] as const));
  const palette=(cy.scratch('paletteId')||'tableau') as NetworkPalette;
  root.setAttribute('data-palette',palette);
  if(appearance){const view=cy.extent();root.setAttribute('data-viewport',`${view.x1} ${view.y1} ${view.w} ${view.h}`);}
  root.setAttribute('data-layout-spacing',String(cy.scratch('layoutSpacing')||1));
  const baseline=new Map((cy.scratch('layoutBaseline') as LayoutPoint[]||[]).map(n=>[n.id,n]));
  const labels=new Map([...root.querySelectorAll('text[data-node-id]')].map(n=>[n.getAttribute('data-node-id'),n]));
  const leaders=new Map([...root.querySelectorAll('path[data-leader]')].map(n=>[n.getAttribute('data-leader'),n]));
  const gradients=new Map([...root.querySelectorAll('linearGradient')].map(n=>[n.id,n]));
  let minX=0,minY=0,maxX=Number(root.viewBox.baseVal.width),maxY=0;
  for(const node of root.querySelectorAll('circle[data-node-id]')){
    const id=node.getAttribute('data-node-id')!,position=positions.get(id);if(!position)continue;
    const live=cy.getElementById(id);node.setAttribute('fill',live.data('color'));node.setAttribute('stroke',live.data('color'));node.setAttribute('data-selected',String(live.selected()));
    const base=baseline.get(id);if(base){node.setAttribute('data-layout-base-x',String(base.x));node.setAttribute('data-layout-base-y',String(base.y));}
    const dx=position.x-numeric(node,'cx'),dy=position.y-numeric(node,'cy');node.setAttribute('cx',String(position.x));node.setAttribute('cy',String(position.y));
    const label=labels.get(id),size=numeric(label||node,'font-size')||20;
    label?.querySelectorAll('tspan').forEach(span=>{const x=numeric(span,'x')+dx,y=numeric(span,'y')+dy;span.setAttribute('x',String(x));span.setAttribute('y',String(y));const width=(span.textContent||'').length*size*0.6;minX=Math.min(minX,x-width/2-20);maxX=Math.max(maxX,x+width/2+20);minY=Math.min(minY,y-size-20);maxY=Math.max(maxY,y+size+20);});
    minX=Math.min(minX,position.x-50);maxX=Math.max(maxX,position.x+50);minY=Math.min(minY,position.y-50);maxY=Math.max(maxY,position.y+50);
    const leader=leaders.get(id),v=leader?.getAttribute('d')?.match(/-?\d+(?:\.\d+)?/g)?.map(Number);if(leader&&v?.length===4)leader.setAttribute('d',`M ${v[0]+dx} ${v[1]+dy} L ${v[2]+dx} ${v[3]+dy}`);
    if(appearance){
      for(const element of [node,label,leader])element?.setAttribute('opacity',live.style('opacity'));
      node.setAttribute('fill-opacity',live.style('background-opacity'));node.setAttribute('stroke',live.style('border-color'));node.setAttribute('stroke-width',String(parseFloat(live.style('border-width'))));node.setAttribute('stroke-opacity','1');
      label?.setAttribute('fill',live.style('color'));
    }
  }
  for(const [index,edge] of [...root.querySelectorAll('path[data-source]')].entries()){
    const a=positions.get(edge.getAttribute('data-source')!),b=positions.get(edge.getAttribute('data-target')!);if(!a||!b)continue;
    const bend=numeric(edge,'data-bend')||0.12,cx=(a.x+b.x)/2+(b.y-a.y)*bend,controlY=(a.y+b.y)/2-(b.x-a.x)*bend;
    edge.setAttribute('d',`M ${a.x} ${a.y} Q ${cx} ${controlY} ${b.x} ${b.y}`);
    minX=Math.min(minX,cx-20);maxX=Math.max(maxX,cx+20);minY=Math.min(minY,controlY-20);maxY=Math.max(maxY,controlY+20);
    const live=cy.getElementById(`link-${index}`);edge.setAttribute('data-selected',String(live.selected()));
    const gradient=gradients.get(edge.getAttribute('data-gradient')!);if(gradient){
      for(const [key,value] of Object.entries({x1:a.x,y1:a.y,x2:b.x,y2:b.y}))gradient.setAttribute(key,String(value));
      const stops=gradient.querySelectorAll('stop');stops[0]?.setAttribute('stop-color',live.data('sourceColor'));stops[1]?.setAttribute('stop-color',live.data('targetColor'));
    }
    if(appearance){
      edge.setAttribute('stroke-opacity',live.style('opacity'));edge.setAttribute('stroke-width',String(parseFloat(live.style('width'))));
      const overlayOpacity=Number(live.style('overlay-opacity'));
      if(overlayOpacity>0){const overlay=edge.cloneNode(false) as SVGPathElement;overlay.removeAttribute('data-source');overlay.removeAttribute('data-target');overlay.setAttribute('stroke',live.style('overlay-color'));overlay.setAttribute('stroke-opacity',String(overlayOpacity*Number(live.style('opacity'))));overlay.setAttribute('stroke-width',String(parseFloat(live.style('width'))+2*parseFloat(live.style('overlay-padding'))));edge.before(overlay);}
    }
  }
  for(const circle of root.querySelectorAll('#legend circle')){const community=Number(circle.nextElementSibling?.textContent?.match(/\d+/)?.[0]);if(community)circle.setAttribute('fill',paletteColor(palette,community));}
  // Export model positions, never the zoomed/panned viewport. Extend the paper if a
  // node was moved outside the original bounds; keep the legend below the graph.
  const legend=root.querySelector('#legend'),firstY=numeric(legend?.querySelector('text')||root,'y'),shift=Math.max(0,maxY+25-firstY);
  if(shift)legend?.setAttribute('transform',`translate(0 ${shift})`);
  const height=Math.max(root.viewBox.baseVal.height+shift,maxY+100)-minY,width=maxX-minX;
  root.setAttribute('viewBox',`${minX} ${minY} ${width} ${height}`);root.setAttribute('height',`${height*180/width}mm`);
  return new XMLSerializer().serializeToString(root);
}

const style:StylesheetJson=[
  {selector:'node',style:{'width':'data(diameter)','height':'data(diameter)','background-color':'data(color)','background-opacity':(node:NodeSingular)=>node.data('nodeOpacity'),'border-width':0.8,'border-color':'data(color)','label':'data(label)','color':'#202e36','font-family':'Arial, Helvetica, sans-serif','font-size':'data(fontSize)','text-halign':'center','text-valign':'center','text-margin-x':(node:NodeSingular)=>node.data('labelX'),'text-margin-y':(node:NodeSingular)=>node.data('labelY'),'text-wrap':'wrap','text-max-width':'280px','text-outline-color':'#ffffff','text-outline-width':0.7,'text-outline-opacity':0.5}},
  {selector:'edge',style:{'curve-style':'unbundled-bezier','control-point-distances':'data(curveDistance)','control-point-weights':0.5,'width':'data(width)','line-fill':'linear-gradient','line-gradient-stop-colors':edge=>[edge.data('sourceColor'),edge.data('targetColor')],'opacity':(edge:EdgeSingular)=>edge.data('opacity'),'target-arrow-shape':'none'}},
  {selector:'node:selected',style:{'border-width':2,'border-color':'#334e68'}},
  {selector:'edge:selected',style:{'opacity':1,'width':4,'overlay-opacity':0.1,'overlay-color':'#126e76'}},
  {selector:'.network-dimmed',style:{'opacity':0.12}},
];

export const InteractiveLiteratureNetwork=forwardRef<InteractiveNetworkHandle,{svg:string;communities:Array<{id:string;community:number}>;onSelect:(id:string)=>void;onSelectEdge?:(source:string,target:string)=>void;highlightIds?:string[];onClearHighlights:()=>void}>(function InteractiveLiteratureNetwork({svg,communities,onSelect,onSelectEdge,highlightIds,onClearHighlights},ref){
  const {t}=useTranslation(),host=useRef<HTMLDivElement>(null),instance=useRef<Core|null>(null),select=useRef(onSelect),selected=useRef<string|null>(null);
  const [error,setError]=useState(''),[ready,setReady]=useState(false),[legend,setLegend]=useState<Array<{color:string;label:string;community:number}>>([]),[caption,setCaption]=useState('');
  const [palette,setPalette]=useState<NetworkPalette>('tableau');
  const [spacing,setSpacing]=useState(1.3);
  select.current=onSelect;
  const edgeSelect=useRef(onSelectEdge);edgeSelect.current=onSelectEdge;
  useImperativeHandle(ref,()=>({exportSvg:()=>instance.current?exportPositions(svg,instance.current,true):svg,exportLayout:()=>instance.current?exportPositions(svg,instance.current):svg,clearSelection:()=>{instance.current?.elements().unselect();selected.current=null;}}),[svg]);
  const applyPalette=(cy:Core,value:NetworkPalette)=>{
    cy.batch(()=>{cy.nodes().forEach(node=>{node.data('color',node.data('isolated')?'#92A0A7':paletteColor(value,node.data('community')));});cy.edges().forEach(edge=>{edge.data({sourceColor:edge.source().data('color'),targetColor:edge.target().data('color')});});});
    cy.scratch('paletteId',value);setPalette(value);setLegend(items=>items.map(item=>({...item,color:paletteColor(value,item.community)})));
  };
  const fit=()=>{const cy=instance.current;if(!cy)return;cy.fit(undefined,35);};
  const zoom=(factor:number)=>{const cy=instance.current;if(cy)cy.zoom({level:cy.zoom()*factor,renderedPosition:{x:cy.width()/2,y:cy.height()/2}});};
  const applySpacing=(cy:Core,value:number)=>{
    const extent=cy.extent(),padding=24/cy.zoom();
    const positions=spreadNetworkLayout(cy.scratch('layoutBaseline') as LayoutPoint[],value,{x1:extent.x1+padding,y1:extent.y1+padding,x2:extent.x2-padding,y2:extent.y2-padding});
    cy.batch(()=>positions.forEach(p=>cy.getElementById(p.id).position({x:p.x,y:p.y})));
    cy.scratch('layoutSpacing',value);setSpacing(value);
  };
  useEffect(()=>{
    let cancelled=false,cy:Core|undefined,observer:ResizeObserver|undefined;
    setReady(false);setError('');
    void (async()=>{
      const root=safeSvg(svg),labels=new Map([...root.querySelectorAll('text[data-node-id]')].map(label=>[label.getAttribute('data-node-id')!,label]));
      const positions=new Map<string,{x:number;y:number}>(),colors=new Map<string,string>(),elements:ElementDefinition[]=[];
      const membership=new Map(communities.map(node=>[node.id,node.community]));
      for(const node of root.querySelectorAll('circle[data-node-id]')){
        const id=node.getAttribute('data-node-id')!,position={x:numeric(node,'cx'),y:numeric(node,'cy')},label=labels.get(id),lines=[...label?.querySelectorAll('tspan')||[]],color=node.getAttribute('fill')||'#92A0A7',fontSize=numeric(label||node,'font-size')||18;
        positions.set(id,position);colors.set(id,color);
        const labelY=lines.length?lines.reduce((s,l)=>s+numeric(l,'y'),0)/lines.length-fontSize*0.34-position.y:0;
        elements.push({group:'nodes',data:{id,community:membership.get(id)||1,isolated:color==='#92A0A7',label:lines.map(l=>l.textContent).join('\n')||id,diameter:2*numeric(node,'r'),color,nodeOpacity:numeric(node,'fill-opacity')||0.88,fontSize,labelX:lines.length?numeric(lines[0],'x')-position.x:0,labelY,baseX:node.hasAttribute('data-layout-base-x')?numeric(node,'data-layout-base-x'):position.x,baseY:node.hasAttribute('data-layout-base-y')?numeric(node,'data-layout-base-y'):position.y},position:{...position},selected:node.getAttribute('data-selected')==='true',grabbable:true,pannable:false});
      }
      for(const [index,edge] of [...root.querySelectorAll('path[data-source]')].entries()){
        const source=edge.getAttribute('data-source')!,target=edge.getAttribute('data-target')!,a=positions.get(source),b=positions.get(target),bend=numeric(edge,'data-bend')||0.12;if(!a||!b)continue;
        elements.push({group:'edges',selected:edge.getAttribute('data-selected')==='true',data:{id:`link-${index}`,source,target,bend,curveDistance:-Math.hypot(b.x-a.x,b.y-a.y)*bend,width:numeric(edge,'stroke-width')||1,opacity:numeric(edge,'stroke-opacity')||0.4,sourceColor:colors.get(source),targetColor:colors.get(target)}});
      }
      const legendRoot=root.querySelector('#legend');
      setLegend([...legendRoot?.querySelectorAll('circle')||[]].map(circle=>({color:circle.getAttribute('fill')||'#999',label:circle.nextElementSibling?.textContent||'',community:Number(circle.nextElementSibling?.textContent?.match(/\d+/)?.[0])||1})));
      setCaption(legendRoot?.querySelector('text')?.textContent||'');
      const {default:cytoscape}=await import('cytoscape');if(cancelled||!host.current)return;
      cy=cytoscape({container:host.current,elements,style,layout:{name:'preset',fit:true,padding:35},minZoom:0.1,maxZoom:5,boxSelectionEnabled:false,selectionType:'single',autoungrabify:false,userPanningEnabled:true,userZoomingEnabled:true});
      instance.current=cy;
      selected.current=cy.nodes(':selected').first().id()||null;
      const savedPalette=root.getAttribute('data-palette');applyPalette(cy,savedPalette&&savedPalette in networkPalettes?savedPalette as NetworkPalette:'tableau');
      cy.on('tap grab','node',event=>{selected.current=event.target.id();select.current(event.target.id());host.current?.focus({preventScroll:true});});
      cy.on('tap','edge',event=>edgeSelect.current?.(event.target.data('source'),event.target.data('target')));
      cy.on('position','node',event=>event.target.connectedEdges().forEach((edge:EdgeSingular)=>{const a=edge.source().position(),b=edge.target().position();edge.data('curveDistance',-Math.hypot(b.x-a.x,b.y-a.y)*edge.data('bend'));}));
      const boundsOptions={includeLabels:true,includeOverlays:false,useCache:false};
      cy.scratch('layoutBaseline',cy.nodes().map(node=>{const p=node.position(),b=node.boundingBox(boundsOptions);return {id:node.id(),x:node.data('baseX'),y:node.data('baseY'),left:b.x1-p.x,right:b.x2-p.x,top:b.y1-p.y,bottom:b.y2-p.y};}));
      const savedSpacing=numeric(root,'data-layout-spacing');
      if(savedSpacing){cy.scratch('layoutSpacing',savedSpacing);setSpacing(savedSpacing);}else{applySpacing(cy,1.3);}
      let previousWidth=host.current.clientWidth;
      observer=new ResizeObserver(()=>{if(!cy||!host.current)return;const width=host.current.clientWidth;cy.resize();if(previousWidth>0&&Math.abs(width-previousWidth)/previousWidth>0.2)cy.fit(undefined,35);previousWidth=width;});observer.observe(host.current);
      cy.scratch('initialPositions',new Map(cy.nodes().map(node=>[node.id(),{...node.position()}])));
      cy.scratch('initialSpacing',savedSpacing||1.3);
      setReady(true);
    })().catch(()=>{if(!cancelled){setReady(false);setError(t('Unable to open the interactive graph. Close and reopen the viewer; SVG export remains available.','交互图加载失败，请退出后重新打开；仍可下载 SVG 查看。'));}});
    return()=>{cancelled=true;observer?.disconnect();cy?.destroy();instance.current=null;selected.current=null;};
  },[svg]);
  useEffect(()=>{const cy=instance.current;if(!cy||!ready)return;const ids=new Set(highlightIds||[]);cy.batch(()=>{cy.elements().removeClass('network-dimmed');if(ids.size){cy.nodes().filter(n=>!ids.has(n.id())).addClass('network-dimmed');cy.edges().filter(e=>!ids.has(e.source().id())||!ids.has(e.target().id())).addClass('network-dimmed');}});},[highlightIds,ready]);
  const reset=()=>{const cy=instance.current;if(!cy)return;const positions=cy.scratch('initialPositions') as Map<string,{x:number;y:number}>;cy.batch(()=>cy.nodes().forEach(node=>{const position=positions.get(node.id());if(position)node.position({...position});}));const value=cy.scratch('initialSpacing');cy.scratch('layoutSpacing',value);setSpacing(value);fit();};
  return <div className="interactive-literature-network">
    <div className="literature-network-controls">
      <button disabled={!ready} className="button button-secondary" type="button" onClick={()=>zoom(1.25)}>{t('Zoom in','放大')}</button>
      <button disabled={!ready} className="button button-secondary" type="button" onClick={()=>zoom(0.8)}>{t('Zoom out','缩小')}</button>
      <button disabled={!ready} className="button button-secondary" type="button" onClick={fit}>{t('Fit view','显示全图')}</button>
      <button disabled={!ready} className="button button-secondary" type="button" onClick={reset}>{t('Reset layout','恢复初始布局')}</button>
      <button disabled={!ready} className="button button-secondary" type="button" onClick={onClearHighlights}>{t('Clear highlights','取消高亮')}</button>
      <label className="network-spacing" title={t('Spread horizontally inside the canvas; node and text sizes stay fixed.','在画布内横向调整间距，节点和文字大小不变。')}>
        <span>{t('Layout spacing','布局疏密')} · {spacing.toFixed(1)}</span><small>{t('Compact','紧凑')}</small>
        <input aria-label={t('Layout spacing','布局疏密')} type="range" min="1" max="2" step="0.1" value={spacing} disabled={!ready} onChange={event=>{const cy=instance.current;if(cy)applySpacing(cy,Number(event.target.value));}}/>
        <small>{t('Spread out','分散')}</small>
      </label>
      <label className="network-palette"><span>{t('Palette','配色')}</span><select aria-label={t('Palette','配色')} value={palette} disabled={!ready} onChange={event=>{if(instance.current)applyPalette(instance.current,event.target.value as NetworkPalette);}}>{Object.entries(networkPalettes).map(([id,item])=><option key={id} value={id}>{t(item.en,item.zh)}</option>)}</select></label>
    </div>
    <p>{t('Drag a node to reposition it. Drag blank space to pan; scroll to zoom inside the fixed window. The legend stays fixed. SVG download keeps your node arrangement.','按住节点拖动位置；拖动空白处平移，滚轮在固定窗口内缩放。图例保持不变，下载 SVG 会保留节点布局。')}</p>
    {error&&<p role="alert">{error}</p>}
    <div ref={host} className="literature-network-canvas" role="group" aria-label={t('Interactive literature network','可交互文献网络图')} tabIndex={0} onKeyDown={event=>{const cy=instance.current,id=selected.current;if(!cy||!id)return;const directions:Record<string,number[]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},d=directions[event.key];if(!d)return;event.preventDefault();const node=cy.getElementById(id),p=node.position(),step=event.shiftKey?15:3;node.position({x:p.x+d[0]*step,y:p.y+d[1]*step});}}/>
    <div className="literature-network-fixed-legend" aria-label={t('Graph legend','图例')}><p>{caption}</p><div>{legend.map(item=><span key={item.label}><i style={{backgroundColor:item.color}}/>{item.label}</span>)}</div><small>{t('Node area: document frequency · Edge width: normalised co-occurrence · Grey nodes: no edges at this threshold.','节点面积：文献频次 · 曲线粗细：归一化共现强度 · 灰色节点：当前阈值下无连线。')}</small></div>
  </div>;
});
