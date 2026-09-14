// Conservative, extractive precedence. Shared words are never sufficient to
// revoke a constraint. Unsupported co-reference remains visible for reasoning.
export const CONSTRAINT_POLICY_VERSION='scoped-constraint-precedence-v1';
export const constraintLanguage=/不要|禁止|仅限|只使用|只用|仅用|仅使用|只允许|只能|必须|不能|不得|不使用|改为|改成|更正|纠正|换成|替换|不再|排除|must not|do not|don't|never use|only use|instead of|rather than|\breplace\b|supersed|correction|exclude|\bno\s+(?:web|online|internet|search|downloads?|uploads?|external calls|strong acids|halogenated solvents)/i;
const revision=/改为|改成|更正|纠正|换成|替换|instead of|rather than|\breplace\b|supersed|\bcorrection\b/i;
const conditional=/如果|假如|除非|假设|是否|要不要|\b(?:if|unless|suppose|what if|could we|should we|would it)\b/i;
const reported=/^(?:[>“"`]|文献|论文|作者|原文|the paper|the author|the source|quoted)/i;
const normalize=s=>String(s).normalize('NFKC').toLowerCase().trim();
export function memorySentences(value){
 const text=String(value||''),parts=[];let start=0;
 for(let i=0;i<text.length;i++)if(/[。！？!?\n]/.test(text[i])||text[i]==='.'&&/^\s+[A-Z]/.test(text.slice(i+1))){const part=text.slice(start,i+1).trim();if(part)parts.push(part);start=i+1;}
 if(text.slice(start).trim())parts.push(text.slice(start).trim());return parts;
}
function facets(value){
 const text=normalize(value),topics=[];
 for(const [name,pattern] of [
  ['temperature',/温度|temperature|°\s*c|\d\s*℃/],
  ['pressure',/压力|压强|\bpressure\b|\d\s*(?:bar|mpa|kpa)\b/],
  ['duration',/反应时间|反应时长|reaction (?:time|duration)|\d\s*(?:hours?|小时|h)\b/],
  ['ph',/\bph\b|酸碱度/],
  ['retrieval',/联网|网络|上网|本地文献|导入文献|\b(?:online|web|internet|imported)\b|local (?:papers|literature|sources)/],
  ['catalyst-loading',/催化剂(?:用量|负载)|catalyst (?:loading|amount|dose)|\b(?:mol|wt)\s*%/],
  ['solvent',/溶剂|\bsolvent\b/],
  ['safety',/强酸|strong acids?|卤代|halogenated|危险|hazard/],
  ['gc-method',/gc[- ]fid|气相色谱/],
  ['nmr-method',/\bnmr\b|核磁/],
  ['output',/输出格式|导出格式|output format|export format/]
 ])if(pattern.test(text))topics.push(name);
 if(/催化剂|\bcatalyst\b/.test(text)&&!topics.includes('catalyst-loading'))topics.push('catalyst');
 return topics;
}
function scopeOf(value){
 const text=normalize(value),groups=[...new Set(text.match(/\b[rs]\d+(?:[-/]\d+)?\b|第\s*(?:\d+|[一二三四五六七八九十百零〇两]+)\s*[组批]|\b[a-z]\s*组|重复\s*\d+|\b(?:replicate|batch|run)\s*\d+\b|\b(?:control|baseline|test) group\b|对照组|实验组|试验组|基线组/g)||[])].sort();
 const purpose=/washing|\bwash\b|cleaning|rinsing|洗涤|清洗|冲洗/.test(text)?'washing':/reaction solvent|反应溶剂/.test(text)?'reaction-solvent':/\bsolvent\b|溶剂/.test(text)?'solvent':'';
 return {groups,purpose,temporary:/本次检索|这次检索|此次回答|这次回答|本次查询|this (?:search|query|answer|request)|for this request/.test(text)};
}
function operator(value){
 if(/不能超过|不得超过|不超过|至多|上限|at most|must not exceed|no more than|maximum/i.test(value))return 'upper-bound';
 if(/不低于|至少|下限|at least|minimum/i.test(value))return 'lower-bound';
 if(/不要|禁止|不能|不得|不使用|不再|must not|do not|don't|never|\bno\b/i.test(value))return 'prohibition';
 return 'setting';
}
function replacementTarget(value){
 const english=value.match(/(?:instead of|rather than)\s+(.+?)(?:[.!?;]|$)/i)||value.match(/\breplace\s+(.+?)\s+with\b/i);
 const chinese=value.match(/把\s*(.+?)\s*(?:改为|改成|换成|替换为)/);
 return (english?.[1]||chinese?.[1]||'').trim().replace(/^["'“”]+|["'“”]+$/g,'');
}
function exactTarget(old,target){
 if(!target||target.length>100)return false;
 const clean=normalize(old).replace(/[。.!]+$/,'').replace(/^(?:only use|use|仅使用|只使用|只用|仅用)\s*/,'');
 if(clean===normalize(target))return true;
 if(/[\p{Script=Han}]/u.test(target))return false;
 const words=normalize(old).match(/[a-z0-9_-]+/g)||[];
 const ignored=new Set(['only','use','do','not','must','never','a','an','the','please','and','keep']);
 const important=words.filter(w=>!ignored.has(w));
 const targets=new Set(normalize(target).match(/[a-z0-9_-]+/g)||[]);
 return important.length>0&&important.every(w=>targets.has(w));
}
function replaceable(old,next,oldStatement,nextStatement){
 if(!revision.test(nextStatement.content)||conditional.test(nextStatement.content)||conditional.test(oldStatement.content))return false;
 if(/(?:do not|don't|must not|never)\s+(?:replace|change|switch)|(?:不要|不得|不能|别)[^，,。;；]{0,40}(?:改为|改成|换成|替换)/i.test(nextStatement.content))return false;
 const oldScope=scopeOf(oldStatement.content),nextScope=scopeOf(nextStatement.content);
 if(oldScope.temporary||nextScope.temporary||JSON.stringify(oldScope)!==JSON.stringify(nextScope))return false;
 const target=replacementTarget(nextStatement.content),explicit=exactTarget(old,target),oldTopics=facets(old),newTopics=facets(next),sameTopic=oldTopics.length===1&&newTopics.length===1&&oldTopics[0]===newTopics[0];
 if(!explicit&&!sameTopic)return false;
 const oldOperator=operator(old),nextOperator=operator(next);
 if(oldOperator==='setting'&&nextOperator==='prohibition')return false;
 if(['upper-bound','lower-bound'].includes(oldOperator)&&oldOperator!==nextOperator)return false;
 if(oldOperator==='prohibition'){
  if(explicit&&nextOperator==='prohibition')return true;
  const permission=/允许|解除|取消.*限制|\ballow\b|\bpermit\b/i.test(next);
  return permission&&sameTopic&&oldTopics[0]==='retrieval'&&/联网|网络|online|web|internet/i.test(old)&&/联网|网络|online|web|internet/i.test(next);
 }
 // A compound requirement without a clear clause boundary stays intact.
 if(/\band\b|并且|同时|以及/.test(old)&&!explicit)return false;
 return true;
}
function explicitSetting(text){return facets(text).length>0&&/设为|设置为|保持|温度为|反应时间为|\bset\b|\bkeep\b|\bmust be\b/i.test(text)&&!conditional.test(text);}
export function protectedResearchStatements(entries){
 const statements=[...new Map(entries.filter(e=>e.role==='researcher').flatMap(e=>memorySentences(e.content).filter(content=>(constraintLanguage.test(content)||explicitSetting(content))&&!reported.test(content)).map(content=>({sourceId:e.sourceId,sequence:e.sequence,content}))).map(s=>[s.content,s])).values()].sort((a,b)=>a.sequence-b.sequence);
 for(let i=0;i<statements.length;i++){
  const statement=statements[i],clauses=statement.content.split(/[;；，]/).filter(s=>s.trim()),replaced=[];
  for(const clause of clauses){
   let successor=null;
   for(const candidate of statements.slice(i+1))if(candidate.content.split(/[;；，]/).some(next=>replaceable(clause,next,statement,candidate)))successor=candidate.sourceId;
   if(successor)replaced.push({content:clause,supersededBy:successor});
  }
  statement.status=conditional.test(statement.content)&&revision.test(statement.content)?'proposal':replaced.length===clauses.length?'superseded':replaced.length?'partially-superseded':'active';
  statement.supersededBy=replaced.length===clauses.length?replaced.at(-1)?.supersededBy||null:null;
  statement.scope=scopeOf(statement.content);
  if(replaced.length&&replaced.length<clauses.length)statement.supersededClauses=replaced;
 }
 return statements;
}
