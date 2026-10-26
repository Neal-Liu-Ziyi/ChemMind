import type {PriorityDimension} from './recommendation-api';

export type DimensionDisplay =
 | {kind:'complete';value:number}
 | {kind:'partial';value:number;range:[number,number];assessed:number;total:number}
 | {kind:'unknown'};

// Presentation of validated, saved criteria. Never impute missing criteria or
// replace the assessment score used for ranking, portfolio selection or exports.
export function dimensionDisplay(d:PriorityDimension|undefined,scale:number):DimensionDisplay {
 if(!d)return {kind:'unknown'};
 if(typeof d.score==='number'&&Number.isFinite(d.score)&&d.score>=0&&d.score<=scale)return {kind:'complete',value:d.score};
 if(scale!==100||!['direct','analogy','rule'].includes(d.basis))return {kind:'unknown'};
 const parts=d.criteria;
 if(!parts||parts.length!==4||new Set(parts.map(p=>p.key)).size!==4||parts.some(p=>p.max!==25||p.score!==null&&(typeof p.score!=='number'||!Number.isFinite(p.score)||p.score<0||p.score>25)))return {kind:'unknown'};
 const assessed=parts.filter(p=>p.score!==null).length;
 if(!assessed||assessed===4)return {kind:'unknown'};
 const low=parts.reduce((n,p)=>n+(p.score??0),0),high=low+25*(4-assessed);
 // Respect server validation: a rejected dimension may retain criteria but
 // expose a different range. It must not acquire a displayed score here.
 if(!d.range||Math.abs(d.range[0]-low)>1e-6||Math.abs(d.range[1]-high)>1e-6)return {kind:'unknown'};
 return {kind:'partial',value:low,range:[low,high],assessed,total:4};
}
