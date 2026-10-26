import {safeSvg} from './InteractiveLiteratureNetwork';

function pdfCompatiblePaint(svg:SVGSVGElement) {
  // svg2pdf does not support SVG gradient strokes. Subdivide each quadratic
  // into exact vector sub-curves and sample its colour gradient, never a bitmap.
  for(const edge of svg.querySelectorAll('path[data-source]')){
    const coordinates=edge.getAttribute('d')?.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)?.map(Number);
    const gradient=[...svg.querySelectorAll('linearGradient')].find(g=>g.id===edge.getAttribute('data-gradient'));
    const context=document.createElement('canvas').getContext('2d');
    const stops=[...gradient?.querySelectorAll('stop')||[]].map(s=>{const color=s.getAttribute('stop-color')||'';if(context){context.fillStyle=color;return context.fillStyle;}return color;});
    if(coordinates?.length!==6||stops.length!==2||!stops.every(s=>/^#[\da-f]{6}$/i.test(s)))continue;
    const [ax,ay,cx,cy,bx,by]=coordinates;
    const rgb=stops.map(s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)));
    const point=(t:number)=>({x:(1-t)**2*ax+2*(1-t)*t*cx+t*t*bx,y:(1-t)**2*ay+2*(1-t)*t*cy+t*t*by});
    for(let i=0;i<16;i++){
      const t=i/16,u=(i+1)/16,p=point(t),q=point(u),middle=(t+u)/2;
      const segment=edge.cloneNode(false) as SVGPathElement;
      segment.setAttribute('d',`M ${p.x} ${p.y} Q ${p.x+(u-t)*((1-t)*(cx-ax)+t*(bx-cx))} ${p.y+(u-t)*((1-t)*(cy-ay)+t*(by-cy))} ${q.x} ${q.y}`);
      segment.setAttribute('stroke',`rgb(${rgb[0].map((v,k)=>Math.round(v+(rgb[1][k]-v)*middle)).join(',')})`);
      segment.setAttribute('stroke-linecap','butt');edge.before(segment);
    }
    edge.remove();
  }
  // PDF conversion paints stroke over fill despite SVG paint-order. Remove the
  // white text halo so labels stay dark and legible instead of washing out.
  for(const label of svg.querySelectorAll('text'))label.setAttribute('stroke','none');
}

// Keep live layout and highlighting, but fit all graph content independently of
// the camera. Pure vector output is resolution-independent, including at 600 dpi.
export async function createNetworkPdf(markup:string) {
  const [{jsPDF}]=await Promise.all([import('jspdf'),import('svg2pdf.js')]);
  const svg=safeSvg(markup);
  svg.querySelector('#legend')?.remove();
  svg.querySelectorAll('text:not([data-node-id])').forEach(element=>element.remove());
  pdfCompatiblePaint(svg);
  const host=document.createElement('div');
  host.style.cssText='position:fixed;left:-100000px;top:0;pointer-events:none;opacity:0';
  host.append(svg);document.body.append(host);
  try {
    await document.fonts.ready;
    const boxes=[...svg.querySelectorAll<SVGGraphicsElement>('#term-nodes,#term-labels,#cooccurrence-edges')].map(element=>element.getBBox()).filter(b=>b.width||b.height);
    if(!boxes.length)throw new Error('No graph elements to export');
    const padding=24,x=Math.min(...boxes.map(b=>b.x))-padding,y=Math.min(...boxes.map(b=>b.y))-padding;
    const width=Math.max(...boxes.map(b=>b.x+b.width))+padding-x,height=Math.max(...boxes.map(b=>b.y+b.height))+padding-y;
    svg.setAttribute('viewBox',`${x} ${y} ${width} ${height}`);
    svg.setAttribute('width',String(width));svg.setAttribute('height',String(height));
    const background=svg.querySelector(':scope > rect');
    for(const [key,value] of Object.entries({x,y,width,height}))background?.setAttribute(key,String(value));
    // Standard two-column figure width; preserve the current layout's aspect ratio.
    const pageWidth=180*72/25.4,pageHeight=pageWidth*height/width;
    const pdf=new jsPDF({unit:'pt',format:[pageWidth,pageHeight],orientation:pageWidth>=pageHeight?'landscape':'portrait',compress:true});
    pdf.setProperties({title:'Literature network',subject:'Current graph layout, without legend'});
    await pdf.svg(svg,{x:0,y:0,width:pageWidth,height:pageHeight});
    return pdf.output('blob');
  }finally{host.remove();}
}
