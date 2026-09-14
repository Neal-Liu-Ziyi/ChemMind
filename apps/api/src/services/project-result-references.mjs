const stripCode=text=>String(text||'').replace(/```[\s\S]*?```|`[^`\n]*`/g,match=>' '.repeat(match.length));
const unsupportedRange=text=>[...text.matchAll(/S(\d+)\s*[-–]\s*S?(\d+)/gi)].some(m=>+m[2]<+m[1]||+m[2]-+m[1]>=100);
const idsIn=text=>{
 const expanded=text.replace(/S(\d+)\s*[-–]\s*S?(\d+)/gi,(whole,a,b)=>+b>=+a&&+b-+a<100?Array.from({length:+b-+a+1},(_,i)=>`S${+a+i}`).join(' '):whole);
 return [...new Set(expanded.match(/\bS\d+\b/gi)||[])].map(id=>id.toUpperCase());
};
const ordinal=text=>{
 if(/^\d+$/.test(text))return Number(text);
 const digits={'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
 if(digits[text])return digits[text];
 if(text.includes('十')){const [a,b]=text.split('十');return (a?digits[a]:1)*10+(b?digits[b]:0);}
 return NaN;
};

// Resolve navigation through the last cited answer in this exact session.
// Prior answer prose and old S labels never become new current evidence.
export function resolveProjectResultReferences(job,prior=[]){
 const message=stripCode(job.message),tokens=[];let invalidRange=false;
 for(const match of message.matchAll(/\[([^\]\n]{1,600})\]/g)){
  if(/(?:样品|samples?)\s*$/i.test(message.slice(0,match.index)))continue;
  if(unsupportedRange(match[1])){invalidRange=true;continue;}
  for(const id of idsIn(match[1]))tokens.push({id,index:match.index,end:match.index+match[0].length});
 }
 for(const match of message.matchAll(/\bS\d+\b/gi)){
  const before=message.slice(Math.max(0,match.index-45),match.index);
  if(tokens.some(t=>t.index<=match.index&&t.end>match.index)||/(?:样品|samples?)\s*\[?\s*$/i.test(before))continue;
  const after=message.slice(match.index+match[0].length,match.index+match[0].length+65);
  if(/引用|来源|刚才|先前|之前|此前|上次|前面|上文|上一条|\b(?:citation|source|previous|earlier|above)\b/i.test(before)||/^(?:\s*(?:from|in)\s+(?:the |your )?(?:previous|earlier|last)\s+(?:answer|response)|\s*在上一条回答)/i.test(after))tokens.push({id:match[0].toUpperCase(),index:match.index,end:match.index+match[0].length});
 }
 const position=message.match(/(倒数)?第\s*([一二三四五六七八九十\d]+)\s*(?:条|个)?\s*(?:测量)?结果/i);
 const english=message.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))\s+(?:measurement\s+)?result\b/i);
 const last=message.match(/最后(?:一)?(?:条|个)\s*结果|\blast\s+(?:measurement\s+)?result\b/i);
 const singular=message.match(/这(?:条|个)结果|那(?:条|个)结果|上(?:一)?(?:条|个)结果|\b(?:this|that|the previous)\s+(?:measurement\s+)?result\b/i);
 const collective=message.match(/(?:这些|那些|上述|上面|刚才|前面)(?:的|那|这|两条|两项|两个|\s)*结果|\b(?:these|those|above|earlier|previous)\s+(?:measurement\s+)?results\b/i);
 const ordinalPhrase=position||english||last;
 if(!tokens.length&&ordinalPhrase&&(/R\d+\s*(?:组)?\s*(?:的)?\s*$/i.test(message.slice(0,ordinalPhrase.index))||/^\s*(?:(?:of|in|from)\s+(?:group\s+)?)R\d+\b/i.test(message.slice(ordinalPhrase.index+ordinalPhrase[0].length))))return {active:false,selectionMessage:message,references:[],nonResultReferences:[],unresolved:[]};
 const active=!!(tokens.length||position||english||last||singular||collective||invalidRange);
 if(!active)return {active:false,selectionMessage:message,references:[],nonResultReferences:[],unresolved:[]};
 const previous=typeof job.projectId==='string'&&typeof job.sessionId==='string'&&job.sessionId?prior.filter(p=>p.projectId===job.projectId&&p.sessionId===job.sessionId&&p.sequence<job.sequence&&p.state==='completed'&&p.result?.citations?.length).sort((a,b)=>b.sequence-a.sequence)[0]:null;
 const result={version:'project-result-references-v1',active:true,sourceJobId:previous?.id||null,selectionMessage:message,references:[],nonResultReferences:[],unresolved:[]};
 for(const token of [...tokens].sort((a,b)=>b.index-a.index))result.selectionMessage=result.selectionMessage.slice(0,token.index)+' '.repeat(token.end-token.index)+result.selectionMessage.slice(token.end);
 if(invalidRange){result.selectionMessage='';result.unresolved.push({reason:'unsupported-citation-range'});return result;}
 if(!previous){result.unresolved.push({reason:'previous-cited-answer-unavailable'});return result;}
 const citations=previous.result.citations.slice(0,100),answer=stripCode(previous.result.answer),answerIds=[...new Set([...answer.matchAll(/\[([^\]\n]+)\]/g)].flatMap(m=>idsIn(m[1])))];
 const missingOrder=unsupportedRange(answer)||answerIds.some(id=>citations.filter(c=>c.id===id).length!==1);
 const ordered=(answerIds.length?answerIds.map(id=>citations.find(c=>c.id===id)).filter(Boolean):citations).filter(c=>c.kind==='project-result');
 let requested=[...new Map(tokens.map(token=>[token.id,token])).values()].sort((a,b)=>a.index-b.index);
 if(requested.length>100){result.unresolved.push({reason:'too-many-reference-labels'});return result;}
 if(!requested.length){
  let selected;
  if(missingOrder||!answerIds.length&&ordered.length>1)result.unresolved.push({reason:'previous-result-order-unavailable'});
  else if(position||english||last){
   const index=position?ordinal(position[2]):english?({first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10}[english[1].toLowerCase()]||parseInt(english[1],10)):1;
   selected=ordered[(last||position?.[1])?ordered.length-index:index-1];
   if(!selected)result.unresolved.push({reason:'previous-result-position-unavailable'});
   else requested=[{id:selected.id,index:(position||english||last).index,end:0}];
  }else if(singular){if(ordered.length!==1)result.unresolved.push({reason:'previous-result-not-unique',count:ordered.length});else requested=[{id:ordered[0].id,index:singular.index,end:0}];}
  else if(collective){
   if(/两条|两项|两个/.test(message)&&ordered.length!==2)result.unresolved.push({reason:'previous-result-count-mismatch',count:ordered.length});
   else if(!ordered.length)result.unresolved.push({reason:'previous-result-unavailable'});
   else requested=ordered.map(c=>({id:c.id,index:collective.index,end:0}));
  }
 }
 for(const token of requested){
  const matches=citations.filter(c=>c.id===token.id);if(matches.length!==1){result.unresolved.push({reason:'previous-citation-unavailable',citationId:token.id});continue;}
  const source=matches[0];
  if(source.kind!=='project-result'){result.nonResultReferences.push({citationId:token.id,kind:source.kind||'unknown',title:String(source.title||'').slice(0,160)});continue;}
  if(source.projectId!==job.projectId||!source.resultId||!Number.isInteger(source.resultVersion)||source.resultVersion<1){result.unresolved.push({reason:'previous-result-identity-unavailable',citationId:token.id});continue;}
  if(result.references.some(r=>r.citationId===token.id))continue;
  const excluded=/(?:排除|不要(?:分析|比较|查看)?|不(?:看|包含|包括)|except|exclude|excluding|without)\s*(?:(?:刚才|前面|上述|引用|来源|的|source|citation)\s*)?(?:(?:\[[^\]]{1,80}\]|S\d+)\s*(?:、|,|，|和|与|and|or|&)\s*)*$/i.test(message.slice(Math.max(0,token.index-160),token.index));
  result.references.push({citationId:token.id,resultId:source.resultId,referencedVersion:source.resultVersion,referencedHash:source.sourceHash||null,title:String(source.title||'').slice(0,160),excluded});
 }
 return result;
}
