const compensatedSum=values=>{
 let sum=0,correction=0;
 for(const value of values){const next=sum+value;correction+=Math.abs(sum)>=Math.abs(value)?(sum-next)+value:(value-next)+sum;sum=next;}
 return sum+correction;
};
export function descriptiveNumericStatistics(values){
 if(!values.length)return {mean:null,sampleSd:null,spreadOverflow:false};
 // Subtract a nearby reference before scaling. Scaling large raw values first
 // loses the small differences that determine replicate variation. If the
 // reference subtraction itself overflows (opposite extreme signs), scale the
 // original values instead; a genuinely unrepresentable SD stays unavailable.
 const anchor=values[0],deltas=values.map(value=>value-anchor),centered=deltas.every(Number.isFinite),working=centered?deltas:values;
 const scale=Math.max(...working.map(Math.abs),0)||1,scaled=working.map(value=>value/scale),scaledMean=compensatedSum(scaled)/values.length;
 const originalScale=Math.max(...values.map(Math.abs),0)||1,nearby=centered&&Math.max(...deltas.map(Math.abs))<=Math.abs(anchor)/2;
 // Nearby values benefit from the exact reference difference. For a wide
 // range, compensated averaging before summation avoids overflow and retains
 // small residuals after opposite large values cancel. Scale very small
 // samples instead so division by n does not erase subnormal observations.
 const mean=nearby?anchor+scaledMean*scale:originalScale<1?compensatedSum(values.map(v=>v/originalScale))/values.length*originalScale:compensatedSum(values.map(v=>v/values.length));
 const spread=values.length>1?Math.sqrt(compensatedSum(scaled.map(value=>(value-scaledMean)**2))/(values.length-1))*scale:null;
 return {mean,sampleSd:spread===null||Number.isFinite(spread)?spread:null,spreadOverflow:spread!==null&&!Number.isFinite(spread)};
}
