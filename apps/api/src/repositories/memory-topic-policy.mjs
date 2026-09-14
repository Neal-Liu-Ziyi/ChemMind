// Coarse bilingual retrieval topics, not chemical identity, role assignment or
// scientific equivalence. Opposite conditions can share a topic intentionally;
// the full applicability/exclusion text must remain available for review.
const topics=[
 ['nickel',['nickel','镍']],['palladium',['palladium','钯']],['platinum',['platinum','铂']],
 ['copper',['copper','铜']],['iron',['iron','铁']],['cobalt',['cobalt','钴']],
 ['oxygen',['oxygen','氧气','氧暴露']],['water',['water','水']],
 ['ethanol',['ethanol','ethyl alcohol','乙醇']],['methanol',['methanol','methyl alcohol','甲醇']],
 ['calibration',['calibration','calibrated','校准','标定']],['deactivation',['deactivation','deactivated','失活']],
 ['recovery',['recovery','workup','work-up','后处理','回收']],['replication',['replicate','replicates','replication','重复性','重复实验']],
];
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function memoryTopicConcepts(value){
 const text=String(value||'').normalize('NFKC');
 return topics.flatMap(([id,aliases])=>{
  const matches=aliases.filter(alias=>new RegExp(/^[a-z]/i.test(alias)?`(?<![a-z0-9])${escape(alias)}(?![a-z0-9])`:escape(alias),'i').test(text));
  return matches.length?[{id,mentions:matches}]:[];
 });
}
