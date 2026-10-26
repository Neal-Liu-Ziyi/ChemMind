// Tableau qualitative palette; colours encode computed communities, not scores.
export const NETWORK_FIGURE_VERSION='bibliometric-v4';
const palette=['#4E79A7','#F28E2B','#E15759','#76B7B2','#59A14F','#EDC948','#B07AA1','#FF9DA7','#9C755F','#BAB0AC'];
const color=community=>palette[community-1]||`hsl(${Math.round((community*137.508)%360)} 45% 48%)`;
const xml=value=>String(value).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const round=x=>Number(x.toFixed(2));
function wrap(text,max=25) {
  const lines=[''];for(const word of text.split(' ')){if(lines.at(-1).length+word.length>max&&lines.at(-1))lines.push(word);else lines[lines.length-1]+=(lines.at(-1)?' ':'')+word;}return lines;
}

export function layoutLiteratureNetwork(graph) {
  const max=Math.max(1,...graph.nodes.map(x=>x.documentFrequency));
  const groups=Math.max(1,...graph.nodes.map(x=>x.community));
  const connected=new Set(graph.allEdges.flatMap(e=>[e.source,e.target]));
  const allNodes=graph.nodes.map((node,i)=>{const a=2*Math.PI*(node.community-1)/groups,b=i*2.399963229728653;return {...node,x:600+190*Math.cos(a)+100*Math.cos(b),y:400+155*Math.sin(a)+80*Math.sin(b),radius:28*Math.sqrt(node.documentFrequency/max),color:connected.has(node.id)?color(node.community):'#92A0A7',isolated:!connected.has(node.id)};});
  const nodes=allNodes.filter(n=>!n.isolated),isolated=allNodes.filter(n=>n.isolated),n=nodes.length;
  const lookup=new Map(nodes.map((x,i)=>[x.id,i]));
  const k=Math.sqrt(640000/Math.max(1,n));
  for(let step=0;step<360;step++) {
    const forces=nodes.map(()=>({x:0,y:0}));
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const dx=nodes[i].x-nodes[j].x,dy=nodes[i].y-nodes[j].y,d=Math.max(1,Math.hypot(dx,dy)),f=k*k/(d*d);
      forces[i].x+=dx*f;forces[i].y+=dy*f;forces[j].x-=dx*f;forces[j].y-=dy*f;
    }
    for(const edge of graph.allEdges){const a=lookup.get(edge.source),b=lookup.get(edge.target),dx=nodes[a].x-nodes[b].x,dy=nodes[a].y-nodes[b].y,d=Math.hypot(dx,dy),f=d/k*edge.weight*0.45;forces[a].x-=dx*f;forces[a].y-=dy*f;forces[b].x+=dx*f;forces[b].y+=dy*f;}
    const temperature=12*(1-step/360)+0.15;
    nodes.forEach((node,i)=>{const f=forces[i];f.x+=(600-node.x)*0.11;f.y+=(390-node.y)*0.11;const norm=Math.max(1,Math.hypot(f.x,f.y));node.x+=f.x/norm*Math.min(norm,temperature);node.y+=f.y/norm*Math.min(norm,temperature);});
  }
  if(n){
    // Orient the longest axis horizontally, then fill the landscape canvas. Coordinates
    // are a visual layout only; weights, document counts and membership are untouched.
    const meanX=nodes.reduce((s,p)=>s+p.x,0)/n,meanY=nodes.reduce((s,p)=>s+p.y,0)/n;
    const xx=nodes.reduce((s,p)=>s+(p.x-meanX)**2,0),yy=nodes.reduce((s,p)=>s+(p.y-meanY)**2,0),xy=nodes.reduce((s,p)=>s+(p.x-meanX)*(p.y-meanY),0);
    const angle=0.5*Math.atan2(2*xy,xx-yy),cos=Math.cos(angle),sin=Math.sin(angle);
    nodes.forEach(p=>{const x=p.x-meanX,y=p.y-meanY;p.x=x*cos+y*sin;p.y=-x*sin+y*cos;});
    const xs=nodes.map(x=>x.x),ys=nodes.map(x=>x.y),minX=Math.min(...xs),minY=Math.min(...ys),cx=(Math.max(...xs)+minX)/2,cy=(Math.max(...ys)+minY)/2;
    const sx=920/Math.max(1,Math.max(...xs)-minX),sy=590/Math.max(1,Math.max(...ys)-minY);
    nodes.forEach(node=>{node.x=600+(node.x-cx)*sx;node.y=350+(node.y-cy)*sy;});
    // Resolve nearby label centres by moving the nodes with them, rather than
    // scattering labels far away on leader lines.
    for(let iteration=0;iteration<90;iteration++)for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const a=nodes[i],b=nodes[j],dx=b.x-a.x,dy=b.y-a.y;
      const widthA=Math.min(240,a.label.length*9),widthB=Math.min(240,b.label.length*9);
      const ox=(widthA+widthB)/2+10-Math.abs(dx),oy=48-Math.abs(dy);
      if(ox>0&&oy>0){const amount=Math.min(oy/2,3)*(1-iteration/110),sign=dy>=0?1:-1;a.y=Math.max(45,a.y-sign*amount);b.y=Math.min(665,b.y+sign*amount);}
    }
  }
  const boxes=[];
  for(const node of nodes) {
    const fontSize=16+10*Math.sqrt(node.documentFrequency/max),lines=wrap(node.label,28),width=Math.max(...lines.map(l=>l.length))*fontSize*0.53+8,height=lines.length*(fontSize+2)+4;
    let best=null;
    for(const gap of [0,5,14,25,40])for(const [dx,dy] of [[0,0],[0,-1],[0,1],[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1]]) {
      const x=node.x+dx*(node.radius+gap+(dx?width/2:0)),y=node.y+dy*(node.radius+gap+(dy?height/2:0));
      const box={x:x-width/2,y:y-height/2,width,height};
      const overlap=boxes.reduce((sum,b)=>sum+Math.max(0,Math.min(box.x+width,b.x+b.width)-Math.max(box.x,b.x))*Math.max(0,Math.min(box.y+height,b.y+b.height)-Math.max(box.y,b.y)),0);
      const hits=nodes.reduce((sum,p)=>sum+(p.id!==node.id&&Math.hypot(p.x-Math.max(box.x,Math.min(p.x,box.x+width)),p.y-Math.max(box.y,Math.min(p.y,box.y+height)))<p.radius+2?1:0),0);
      const outside=box.x<12||box.x+width>1188||box.y<12||box.y+height>710;
      const score=overlap*20+hits*160+(outside?1e7:0)+gap+Math.hypot(x-node.x,y-node.y)*1.5;
      if(!best||score<best.score)best={...box,cx:x,cy:y,score};
    }
    node.labelBox={...best,lines,fontSize};boxes.push(best);
  }
  isolated.forEach((node,i)=>{node.x=40+(i%4)*295;node.y=752+Math.floor(i/4)*34;node.labelBox={cx:node.x+130,cy:node.y,lines:wrap(node.label,27),fontSize:14};});
  return [...nodes,...isolated];
}

export function renderLiteratureNetworkSvg(graph) {
  const nodes=layoutLiteratureNetwork(graph),lookup=new Map(nodes.map(n=>[n.id,n]));
  const groups=[...new Set(nodes.filter(n=>!n.isolated).map(n=>n.community))].sort((a,b)=>a-b),isolated=nodes.filter(n=>n.isolated),legendY=isolated.length?766+Math.ceil(isolated.length/4)*34:735,height=legendY+48;
  const out=[`<svg xmlns="http://www.w3.org/2000/svg" width="180mm" height="${round(height*180/1200)}mm" viewBox="0 0 1200 ${height}" role="img" aria-labelledby="network-desc">`,
    `<desc id="network-desc">${xml(`Document-level term co-occurrence, ${graph.coverage.uniqueDocuments} documents. Node area scales with document frequency; colors show algorithmic communities. Lines are lexical co-occurrence, not reaction or citation links. Corpus ${graph.corpusHash}.`)}</desc>`,
    `<metadata>${xml(JSON.stringify({version:graph.version,figureVersion:NETWORK_FIGURE_VERSION,corpusHash:graph.corpusHash,options:graph.options,coverage:graph.coverage}))}</metadata>`,
    '<rect width="100%" height="100%" fill="white"/>','<defs>'];
  graph.edges.forEach((edge,i)=>{const a=lookup.get(edge.source),b=lookup.get(edge.target);out.push(`<linearGradient id="edge-${i}" gradientUnits="userSpaceOnUse" x1="${round(a.x)}" y1="${round(a.y)}" x2="${round(b.x)}" y2="${round(b.y)}"><stop stop-color="${a.color}"/><stop offset="1" stop-color="${b.color}"/></linearGradient>`);});
  out.push('</defs><g id="cooccurrence-edges" fill="none" stroke-linecap="round">');
  graph.edges.forEach((edge,i)=>{const a=lookup.get(edge.source),b=lookup.get(edge.target),bend=0.08+(i%4)*0.025;out.push(`<path data-source="${xml(edge.source)}" data-target="${xml(edge.target)}" data-bend="${bend}" data-gradient="edge-${i}" d="M ${round(a.x)} ${round(a.y)} Q ${round((a.x+b.x)/2+(b.y-a.y)*bend)} ${round((a.y+b.y)/2-(b.x-a.x)*bend)} ${round(b.x)} ${round(b.y)}" stroke="url(#edge-${i})" stroke-opacity="${round(0.37+edge.weight*0.29)}" stroke-width="${round(1.15+edge.weight*2.8)}"><title>${xml(`${a.label} / ${b.label}: ${edge.documentCount} documents; Ochiai ${edge.weight.toFixed(3)}`)}</title></path>`);});
  out.push('</g><g id="term-nodes">');
  for(const node of nodes)out.push(`<circle id="${xml(node.id)}" data-node-id="${xml(node.id)}" cx="${round(node.x)}" cy="${round(node.y)}" r="${round(node.radius)}" fill="${node.color}" fill-opacity="${node.isolated?0.65:0.88}" stroke="${node.color}" stroke-opacity="0.4" stroke-width="0.8"><title>${xml(`${node.label}: ${node.documentFrequency} documents, cluster ${node.community}`)}</title></circle>`);
  out.push('</g><g id="term-labels" font-family="Arial, Helvetica, sans-serif" fill="#26343B">');
  for(const node of nodes){const b=node.labelBox;if(!node.isolated&&Math.hypot(b.cx-node.x,b.cy-node.y)>node.radius+45)out.push(`<path data-leader="${xml(node.id)}" d="M ${round(node.x)} ${round(node.y)} L ${round(b.cx)} ${round(b.cy)}" stroke="#5B6770" stroke-opacity="0.35" stroke-dasharray="2 3" stroke-width="0.7"/>`);out.push(`<text data-node-id="${xml(node.id)}" text-anchor="middle" font-size="${round(b.fontSize)}" stroke="white" stroke-opacity="0.65" stroke-width="1.5" paint-order="stroke" stroke-linejoin="round">${b.lines.map((line,i)=>`<tspan x="${round(b.cx)}" y="${round(b.cy-(b.lines.length-1)*(b.fontSize+3)/2+i*(b.fontSize+3)+b.fontSize*0.34)}">${xml(line)}</tspan>`).join('')}</text>`);}
  if(isolated.length)out.push('<text x="26" y="724" font-size="13" fill="#687780">No co-occurrence links at this threshold</text>');
  if(!nodes.length)out.push('<text x="600" y="360" text-anchor="middle" font-size="22">No terms meet the selected threshold</text>');
  out.push('</g><g id="legend" font-family="Arial, Helvetica, sans-serif" font-size="17" fill="#4A5962">',
    `<text x="26" y="${legendY}" font-size="13">${graph.coverage.uniqueDocuments} documents · ${nodes.length} terms · ${graph.edges.length}/${graph.allEdges.length} links · Area: document frequency · Width: Ochiai similarity</text>`);
  for(let i=0;i<groups.length;i++){const group=groups[i],x=26+i*100,y=legendY+28;out.push(`<circle cx="${x+5}" cy="${y-4}" r="5" fill="${color(group)}"/><text x="${x+17}" y="${y}" font-size="13">${xml(`Cluster ${group}`)}</text>`);}
  out.push('</g></svg>');return out.join('\n');
}
