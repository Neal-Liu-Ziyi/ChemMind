import {useTranslation} from './localization';
import {dimensionNames,type PriorityAssessment,type CompoundSummary} from './recommendation-api';
import {dimensionDisplay} from './recommendation-score-display';

const keys=Object.keys(dimensionNames);
const colors=['#2563eb','#d97706','#15803d','#a21caf','#dc2626','#008995','#6d28d9','#ad5e33'];
export function substrateColor(index:number){return colors[index]||`hsl(${(index*137.508)%360} 65% 40%)`;}
const polar=(r:number,a:number)=>[360+r*Math.cos(a),350+r*Math.sin(a)];
const pair=(p:number[])=>p.join(',');
const shortName=(name:string)=>name.replace(/[（(](?:假定)?(?:模型底物|模型烯烃|固定组分|第三组分)[）)]$/u,'').trim();
const angle=(i:number)=>-Math.PI+i*Math.PI/(keys.length-1);
function sector(a:number,b:number){return `M${pair(polar(240,a))} A240,240 0 0 1 ${pair(polar(240,b))} L${pair(polar(60,b))} A60,60 0 0 0 ${pair(polar(60,a))} Z`;}

export function RecommendationChart({items,allItems,chemicalSummary,reference,backgroundLabel,scale=4}:{scale?:number;items:PriorityAssessment[];allItems:PriorityAssessment[];chemicalSummary?:CompoundSummary;reference:(id:string)=>string;backgroundLabel:string}){
 const {t}=useTranslation();
 const color=(id:string)=>substrateColor(Math.max(0,allItems.findIndex(c=>c.candidateId===id)));
 const compounds=chemicalSummary?.compounds||[];
 const legendRows=Math.ceil(items.length/2),compoundY=734+legendRows*30,height=compoundY+compounds.length*27+40;
 return <svg viewBox={`0 0 720 ${height}`} role="img" aria-label={t('Substrate scores and individual compound shares','底物六项评分与独立化合物占比')}>
  <text x="360" y="28" textAnchor="middle" fontSize="20" fontWeight="600">{t('Substrate recommendation scores','底物推荐评分')}</text>
  <text x="360" y="49" textAnchor="middle" fontSize="13">{t('Six axes = metrics · one color and line per substrate','六条轴对应六项指标 · 每种底物一种颜色与连线')}</text>
  <text x="360" y="70" textAnchor="middle" fontSize="11"><title>{backgroundLabel}</title>{t('Fixed: ','固定：')}{backgroundLabel.length>62?backgroundLabel.slice(0,61)+'…':backgroundLabel}</text>
  <g aria-label={t('Individual compound pie chart','独立化合物饼图')}>
   {compounds.map((c,i)=>{const start=i*Math.PI/compounds.length,end=(i+1)*Math.PI/compounds.length,p=polar(190,(start+end)/2);return <g key={i} data-compound={i} data-share={1/compounds.length}>
    <path d={sector(start,end)} fill={color(c.candidateIds[0])} fillOpacity=".25" stroke="var(--priority-background)" strokeWidth="2"/>
    <title>{`${c.name} · ${t(c.group.english,c.group.name)} · 1/${compounds.length} · ${(100/compounds.length).toFixed(1)}%`}</title>
    {compounds.length<=16&&<text x={p[0]} y={p[1]} textAnchor="middle" fontSize="13">{c.references[0]}{compounds.length<=10&&<tspan x={p[0]} dy="17">{shortName(c.name).length>7?shortName(c.name).slice(0,6)+'…':shortName(c.name)}</tspan>}</text>}
   </g>;})}
   {!compounds.length&&<text x="360" y="470" textAnchor="middle" fontSize="15">{t('No selected compounds to count','暂无入选化合物可统计')}</text>}
  </g>
  {[0,1,2,3,4].map(v=><g key={v}><path d={`M${360-(60+45*v)},350 A${60+45*v},${60+45*v} 0 0 1 ${360+(60+45*v)},350`} fill="none" stroke="var(--priority-grid)"/><text x={360-(60+45*v)} y="341" fontSize="11">{v*scale/4}</text></g>)}
  {keys.map((key,i)=>{
   const end=polar(240,angle(i)),label=polar(270,angle(i));
   const edge=i===0||i===keys.length-1;
   const x=edge?end[0]+(i===0?-14:14):label[0];
   const y=edge?322:label[1]+(['information','novelty'].includes(key)?9:-5);
   return <g key={key} data-axis={key}>
    <line x1="360" y1="350" x2={end[0]} y2={end[1]} stroke="var(--priority-grid)"/>
    {key==='safety'?<text x={label[0]} y={label[1]-14} textAnchor="start" fontSize="15" fontWeight="600"><tspan x={label[0]}>{t('Safety','安全可控性')}</tspan><tspan x={label[0]} dy="20">{t('(preassessment)','（预评估）')}</tspan></text>:<text x={x} y={y} textAnchor={edge?(i===0?'end':'start'):'middle'} fontSize="15" fontWeight="600">{t(...dimensionNames[key])}</text>}
   </g>;
  })}
  {items.map(item=>{const values=keys.map(key=>dimensionDisplay(item.dimensions.find(d=>d.key===key),scale)),points=values.map((v,i)=>v.kind==='unknown'?null:polar(60+180*v.value/scale,angle(i)));return <g key={item.candidateId} data-series={item.candidateId}>
   {points.map((point,i)=>{const value=values[i];if(!point||value.kind==='unknown')return null;const next=points[i+1];return <g key={keys[i]}>
    {next&&<line data-score-link={`${keys[i]}:${keys[i+1]}`} data-score-link-kind={value.kind==='partial'||values[i+1].kind==='partial'?'partial':'complete'} x1={point[0]} y1={point[1]} x2={next[0]} y2={next[1]} stroke={color(item.candidateId)} strokeWidth="2" strokeOpacity=".8"/>}
    <circle data-range={value.kind==='partial'?value.range.join(','):undefined} data-dimension={keys[i]} data-score-kind={value.kind} data-score={value.kind==='complete'?value.value:undefined} data-known-score={value.kind==='partial'?value.value:undefined} cx={point[0]} cy={point[1]} r="5" fill={value.kind==='partial'?'var(--priority-background)':color(item.candidateId)} stroke={value.kind==='partial'?color(item.candidateId):'var(--priority-background)'} strokeWidth={value.kind==='partial'?2:1}><title>{`${reference(item.candidateId)} ${item.name} · ${t(...dimensionNames[keys[i]])}: `}{value.kind==='partial'?t(`Known subtotal ${Number(value.value.toFixed(2))}; ${value.assessed}/${value.total} criteria assessed; possible range ${value.range.map(v=>Number(v.toFixed(2))).join('–')}/100. Not a complete score or confidence interval.`,`已知分项合计 ${Number(value.value.toFixed(2))}；已评 ${value.assessed}/${value.total} 项；可能区间 ${value.range.map(v=>Number(v.toFixed(2))).join('–')}/100。不是完整得分或统计置信区间。`):`${scale===100?Math.round(value.value):value.value}/${scale}`}</title></circle>
   </g>;})}
  </g>;})}
  <circle cx="360" cy="350" r="43" fill="var(--priority-background)"/>
  <text x="360" y="347" textAnchor="middle" fontSize="22">{items.length}</text><text x="360" y="368" textAnchor="middle" fontSize="12">{t('displayed','展示底物')}</text>
  <text x="360" y="620" textAnchor="middle" fontSize="15">{t(`Lower: ${compounds.length} unique selected compounds, equal shares.`,`下半图：${compounds.length} 个入选独立化合物，每种一份、等面积。`)}</text>
  <text x="360" y="644" textAnchor="middle" fontSize="13">{t('Shares represent compound counts, not scores or yields.','扇区占比表示化合物数量，不代表得分、用量或产率。')}</text>
  <text x="360" y="670" textAnchor="middle" fontSize="13">{scale===100?t('One color per substrate. Solid points: full scores; hollow points: known subtotals.','同一底物同色实线连接；实心点：完整评分；空心点：已知分项合计。'):t('Missing scores break lines; 0 is on the inner ring. Overlaps can be filtered.','缺分留空并断线；0 分在内圈。同分点重叠时可用上方多选筛选。')}</text>
  {scale===100&&<text x="360" y="688" textAnchor="middle" fontSize="11">{t('Hover or expand score details for missing-data bounds. Fully unknown axes break lines.','缺项区间见悬浮提示及评分详情；全部未知仍断线，同分点可能重叠。')}</text>}
  <g aria-label={t('Substrate color legend','底物颜色图例')}>
   {items.map((item,i)=><g key={item.candidateId} transform={`translate(${30+i%2*350},${704+Math.floor(i/2)*30})`}><line x1="0" y1="0" x2="20" y2="0" stroke={color(item.candidateId)} strokeWidth="2"/><circle cx="10" cy="0" r="4" fill={color(item.candidateId)}/><text x="29" y="5" fontSize="14"><title>{item.name}</title>{reference(item.candidateId)} · {item.name.length>24?item.name.slice(0,23)+'…':item.name}</text></g>)}
  </g>
  <text x="30" y={compoundY} fontSize="15" fontWeight="600">{t('Lower chart · compound names and classes','下半图 · 化合物名称与分类')}</text>
  {compounds.map((c,i)=><g key={i} transform={`translate(30,${compoundY+27+i*27})`}><rect x="0" y="-10" width="13" height="13" fill={color(c.candidateIds[0])}/><text x="24" y="2" fontSize="13"><title>{c.references.join(' / ')} · {c.name}</title>{c.references[0]} · {c.name.length>25?c.name.slice(0,24)+'…':c.name} · {t(c.group.english,c.group.name)} · {(100/compounds.length).toFixed(1)}%</text></g>)}
  {!items.length&&<text x="360" y="240" textAnchor="middle" fontSize="15">{t('Select substrates above the chart','请在图上方选择要展示的底物')}</text>}
 </svg>;
}
