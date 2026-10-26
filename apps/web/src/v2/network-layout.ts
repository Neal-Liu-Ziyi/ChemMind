export interface LayoutPoint {id:string;x:number;y:number;left:number;right:number;top:number;bottom:number}
export interface LayoutBounds {x1:number;y1:number;x2:number;y2:number}

// Spread horizontally into the existing viewport, preserving node/text sizes
// and vertical arrangement. Never fit/zoom the camera to fake more space.
export function spreadNetworkLayout(input:LayoutPoint[],spacing:number,bounds:LayoutBounds) {
  if(!input.length)return [];
  const factor=Math.max(1,Math.min(2,spacing)),cx=input.reduce((sum,n)=>sum+n.x,0)/input.length;
  const width=bounds.x2-bounds.x1;
  const span=(scale:number)=>{
    const left=Math.min(...input.map(n=>cx+(n.x-cx)*scale+n.left));
    const right=Math.max(...input.map(n=>cx+(n.x-cx)*scale+n.right));
    return {left,right,width:right-left};
  };
  const centreSpan=Math.max(...input.map(n=>n.x))-Math.min(...input.map(n=>n.x));
  let low=0,high=1+width/Math.max(1,centreSpan);
  for(let i=0;i<40;i++){const mid=(low+high)/2;if(span(mid).width<=width)low=mid;else high=mid;}
  const compact=Math.min(1,low),scale=compact+(low-compact)*(factor-1);
  const box=span(scale),shift=(bounds.x1+bounds.x2-box.left-box.right)/2;
  return input.map(n=>({...n,x:cx+(n.x-cx)*scale+shift,y:n.y}));
}
