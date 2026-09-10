const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const stop=new Set('the and or of in on to for a an this these those project papers paper literature search find analyse analyze imported existing please compare evidence no new without online web download downloads research local only do not use read reading review relevant supporting contrary'.split(' '));
export function localQueryTerms(queries=[]){
  return [...new Set((Array.isArray(queries)?queries:[]).slice(0,8).flatMap(q=>String(q).match(/[\p{L}][\p{L}\p{N}-]{1,50}/gu)||[]).map(s=>s.toLowerCase()).filter(s=>!stop.has(s)))].slice(0,48);
}
export function validLocalQueries(queries=[]){return (Array.isArray(queries)?queries:[]).map(q=>String(q).trim().slice(0,160)).filter(q=>localQueryTerms([q]).length).slice(0,6);}

export function classifyResearchChunk(row){
  const text=String(row.retrieval_text||'').trim(),flat=normalize(text);
  if(!text)return {role:'unusable',reason:'empty'};
  if(['section','page_furniture','reference_entry'].includes(row.kind))return {role:'metadata',reason:'non-body-object'};
  const paragraphs=text.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean);
  const reference=p=>/^(?:\[\d+\]\s*)?[A-Z][\p{L}'-]+,\s*[A-Z]\./u.test(p)&&/\b(?:19|20)\d{2}[a-z]?\b/.test(p)&&/\b\d+\s*[,;:]\s*\d+\s*[-–]\s*\d+/.test(p);
  if(paragraphs.length>=2&&paragraphs.every(reference))return {role:'metadata',reason:'reference-list'};
  if(flat===normalize(row.title)&&row.title)return {role:'metadata',reason:'paper-title'};
  if(/^(abstract|introduction|conclusions?|results(?: and discussion)?|discussion|materials? and methods?|experimental(?: section)?|acknowledg(e)?ments?|references|highlights|graphical abstract|摘要|引言|结论|参考文献)$/.test(flat))return {role:'metadata',reason:'section-heading'};
  const statement=/\b(was|were|show(?:ed|s)?|found|observed|investigated|studied|measured|reported|obtained|performed|increased|decreased|prepared|synthesi[sz]ed|calculated|determined|achieved|reused|reacted|exhibited)\b|结果表明|测定|实验结果|提高了|降低了/i.test(text);
  // Mixed abstract/body blocks stay intact, including their source coordinates.
  const scientificSentence=/\b(reaction|catalyst|yield|conversion|kinetic|temperature|concentration)\b/i.test(text)&&/\b(is|are|has|have|can|using)\b/i.test(text)&&text.length>80&&!/^keywords?\s*:/i.test(text);
  if(statement||scientificSentence||row.kind==='table')return {role:'research',reason:'body-or-results'};
  const publication=/contents lists available|available online|sciencedirect|all rights reserved|copyright|©|jointly published|published (?:by|online)|received\s*:?\s*\d|accepted\s*:?\s*\d|revised\s*:?\s*\d|\bissn\b|open access article|creativecommons|收稿日期|版权|出版日期/i;
  if(publication.test(text))return {role:'metadata',reason:'publication-info'};
  if(/^(keywords?|key words?|article (?:info|history)|corresponding author|e-?mail|通讯作者|关键词)\s*[:：]/i.test(text))return {role:'metadata',reason:'bibliographic-info'};
  if(/^(molecules|elsevier|springer|wiley|science ?direct)(?:\s+(article|research article|journal))*$/i.test(flat))return {role:'metadata',reason:'publisher-brand'};
  const pages=(row.source_objects?.locators||[]).map(l=>l.pageNumber);
  const firstPage=!pages.length||pages.every(p=>p===1);
  if(firstPage&&/\b(department|university|faculty|school of|institute of|laboratory of)\b|大学|学院|通讯地址/i.test(text))return {role:'metadata',reason:'affiliation'};
  const names=text.match(/\b[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)?\s+[A-Z][a-z]+\b/g)||[];
  if(firstPage&&names.length>=2&&/[,;&†‡]|\s[a-z]\s/.test(text)&&!/[.!?]\s+[A-Z]/.test(text))return {role:'metadata',reason:'author-list'};
  return {role:'research',reason:'candidate-body'};
}
export function prioritizeResearchChunks(rows,{preferSections=false}={}){
  const sectionScore=row=>/methods?|experimental|results?|discussion|conclusions?|方法|结果|结论/i.test((row.section_path||[]).join(' '))?1:0;
  return rows.map(row=>({...row,contentClassification:classifyResearchChunk(row)})).filter(r=>r.contentClassification.role==='research').sort((a,b)=>
    (preferSections?sectionScore(b)-sectionScore(a):0)||(Number(b.rank)||0)-(Number(a.rank)||0)||sectionScore(b)-sectionScore(a)||Math.min(String(b.retrieval_text).length,700)-Math.min(String(a.retrieval_text).length,700)||a.ordinal-b.ordinal);
}
