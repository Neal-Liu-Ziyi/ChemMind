// Literal record identities are retrieval hints, never scientific equivalence.
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function occurrences(message,value){
 if(!value)return [];
 const matches=[];for(const match of message.matchAll(new RegExp(escape(String(value)),'giu'))){
  const before=message.slice(0,match.index),after=message.slice(match.index+match[0].length);
  if(/[a-z0-9_-]$/i.test(before)||/^[a-z0-9_-]|^\.[a-z0-9]/i.test(after))continue;
  // [S1] is a citation marker, not an implicit sample identity.
  if(/^S\d+$/i.test(value)&&before.endsWith('[')&&after.startsWith(']')&&!/(?:样品|samples?)\s*$/i.test(before.slice(0,-1)))continue;
  if(String(value).length<3&&!/[a-z]\d/i.test(value)&&!/(?:sample|group|样品|组)\s*$/i.test(before))continue;
  const excluded=/(?:排除|不要(?:分析|比较|查看)?|不(?:看|包含|包括)|except|exclude|excluding|without)\s*(?:(?:组|样品|groups?|samples?)\s*)?(?:[a-z0-9_.-]+\s*(?:、|,|，|和|与|及|或者|and|or|&)\s*(?:(?:组|样品|groups?|samples?)\s*)?)*$/i.test(before.slice(-160));
  matches.push({index:match.index,end:match.index+match[0].length,excluded});
 }return matches;
}
const same=(a,b)=>String(a||'').toLowerCase()===String(b||'').toLowerCase();
function matches(candidate,reference){
 const s=candidate.source,p=candidate.protocol;
 if(reference.type==='group')return same(p?.designRun?.id,reference.value)&&(!reference.replicates?.length||reference.replicates.includes(p?.replicateIndex));
 if(reference.type==='plan')return same(p?.proposalCandidateVersionId,reference.value);
 if(reference.type==='sample')return same(candidate.sampleId,reference.value);
 if(reference.type==='experiment')return same(s.experimentId,reference.value);
 return same(s.resultId,reference.value);
}
export function rankProjectResults(candidates,message,experiments=[],{references=[],requireExplicit=false}={}){
 message=String(message||'').slice(0,12000);
 const vocabulary={group:new Set(experiments.map(e=>e.protocol?.designRun?.id).filter(Boolean)),plan:new Set(experiments.map(e=>e.protocol?.proposalCandidateVersionId).filter(Boolean)),sample:new Set(candidates.map(c=>c.sampleId).filter(Boolean)),experiment:new Set(candidates.map(c=>c.source.experimentId)),result:new Set(candidates.map(c=>c.source.resultId))};
 if(/结果|组|分析|比较|实验|样品|\b(?:result|group|sample|compare|analy[sz]e|experiment)s?\b/i.test(message)){
  for(const m of message.matchAll(/\bR\d+\b/gi))vocabulary.group.add(m[0]);
  for(const m of message.matchAll(/(?:样品\s*|\bsamples?\b\s*)(?:\[\s*)?([A-Za-z0-9][A-Za-z0-9_.-]*)/gi))vocabulary.sample.add(m[1]);
  if(/样品|\bsamples?\b/i.test(message))for(const m of message.matchAll(/\bS\d+\b/gi))vocabulary.sample.add(m[0]);
  for(const m of message.matchAll(/\b(EXP|RES)-[A-Za-z0-9_-]+\b/gi))vocabulary[m[1].toUpperCase()==='EXP'?'experiment':'result'].add(m[0]);
 }
 const refs=[];for(const [type,values] of Object.entries(vocabulary))for(const value of values){const hit=occurrences(message,value).at(-1);if(hit&&!refs.some(r=>r.type===type&&same(r.value,value)))refs.push({type,value,...hit});}
 for(const reference of references)if(!refs.some(r=>r.type==='result'&&r.value===reference.resultId))refs.push({type:'result',value:reference.resultId,index:0,end:0,excluded:reference.excluded});
 refs.sort((a,b)=>a.index-b.index||a.type.localeCompare(b.type));
 const groups=refs.filter(r=>r.type==='group'),repeats=[...message.matchAll(/(?:重复\s*|\b(?:replicate|repeat)\s*)(\d+)/gi)].map(m=>({index:m.index,end:m.index+m[0].length,value:Number(m[1])}));
 const between=groups.length?message.slice(groups[0].index,groups.at(-1).end):'';
 const bareGroups=groups.reduce((s,g)=>s.replace(new RegExp(escape(g.value),'gi'),''),between);
 const sharedRepeat=repeats.length===1&&(groups.every(g=>g.end<=repeats[0].index)||groups.every(g=>g.index>repeats[0].index))&&/^(?:\s|,|、|和|与|及|and|versus|vs\.?)*$/i.test(bareGroups);
 for(let i=0;i<groups.length;i++){
  const g=groups[i],end=groups[i+1]?.index??message.length,tail=message.slice(g.end,end),slash=tail.match(/^\s*\/\s*(\d+)/);
  g.replicates=sharedRepeat?[repeats[0].value]:slash?[Number(slash[1])]:[];
 }
 if(!sharedRepeat)for(const repeat of repeats){
  const prefix=groups.find(g=>g.index>=repeat.end&&/^\s*(?:的|组)?\s*$/.test(message.slice(repeat.end,g.index)));
  const owner=prefix||groups.filter(g=>g.end<=repeat.index).at(-1);
  if(owner&&!owner.replicates.includes(repeat.value))owner.replicates.push(repeat.value);
 }
 const included=refs.filter(r=>!r.excluded),excluded=refs.filter(r=>r.excluded),broad=/所有(?:组|结果|实验)|全部(?:组|结果|实验)|其他组|其余组|\b(?:all (?:groups|results|experiments)|other groups|remaining groups)\b/i.test(message);
 const globalRepeats=!groups.length?repeats.map(r=>r.value):[];
 const plans=included.filter(r=>r.type==='plan'),targets=included.filter(r=>r.type!=='plan');
 const relevant=candidates.filter(c=>!excluded.some(r=>matches(c,r))&&(!plans.length||plans.some(r=>matches(c,r)))&&(!globalRepeats.length||globalRepeats.includes(c.protocol?.replicateIndex))&&(broad||!targets.length&&!requireExplicit||targets.some(r=>matches(c,r))));
 const rank=(a,b)=>b.score-a.score||b.recordedAt-a.recordedAt||a.source.key.localeCompare(b.source.key);
 const ranked=relevant.map(c=>({...c,score:20*included.filter(r=>r.type!=='group'&&matches(c,r)).length+5*included.filter(r=>r.type==='group'&&matches(c,r)).length+(c.graphMatch?1:0)})).sort(rank);
 // Round-robin across requested groups/identities (and their approval versions)
 // so one recently measured group cannot consume all bounded context slots.
 const buckets=new Map();for(const c of ranked){
  const anchors=included.filter(r=>matches(c,r));
  const key=anchors.find(r=>!['group','plan'].includes(r.type))?`record:${c.source.resultId}`:groups.length||broad?`group:${c.protocol?.designRun?.id||'unknown'}:${c.protocol?.proposalCandidateVersionId||'unknown'}`:'all';
  if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(c);
 }
 const ordered=[];while([...buckets.values()].some(b=>b.length))for(const bucket of buckets.values())if(bucket.length)ordered.push(bucket.shift());
 const missingReferences=included.filter(r=>!relevant.some(c=>matches(c,r))).map(({type,value,replicates})=>({type,value,...(replicates?.length?{replicates}: {})}));
 const ambiguousGroups=groups.filter(g=>!g.excluded).flatMap(g=>{const versions=new Set(relevant.filter(c=>matches(c,g)).map(c=>c.protocol?.proposalCandidateVersionId||'unknown'));return versions.size>1?[{group:g.value,approvalVersions:versions.size}]:[];});
 return {candidates:ordered,scope:{kind:included.length?'explicit-identities':broad?'all-groups':globalRepeats.length?'replicates':'related-or-recent',references:refs.map(({type,value,excluded,replicates})=>({type,value,excluded,...(replicates?.length?{replicates}:{})})),globalReplicates:globalRepeats,broad,missingReferences,ambiguousGroups}};
}
