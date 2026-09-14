// Execution facts are supplied by the workflow, never inferred from model prose.
export function searchClaimIssues(value,execution) {
  const issues=[];
  const sentences=String(value||'').split(/(?<=[。！？!?\n])|(?<=\.)\s+/);
  for(const sentence of sentences){
    // Do not mistake a limitation, question, quotation, or future suggestion for
    // the assistant's claim that an operation actually happened.
    const checked=sentence.replace(/[“「『][\s\S]*?[”」』]|"[^"\n]*"/g,'');
    const clauses=checked.split(/[，,；;]|但是|然而|不过|但|\bbut\b|\bhowever\b/i);
    const positive=clauses.filter(clause=>!/(?:尚未|还没|没有|未曾|并未|未进行|未执行|未开展|未完成|未开始|未触发|不执行|不进行|不开启|不会|不能声称|无法确认).{0,25}(?:检索|搜索|查|搜|阅读|全文)|(?:检索|搜索|阅读|读取).{0,20}(?:未完成|未开始|没有完成)|\b(?:have not|haven't|did not|didn't|will not|won't|not yet|no (?:further |new )?search|cannot claim)\b/i.test(clause)&&!/(?:可以|建议|计划|希望|需要|准备|下一步).{0,12}(?:检索|搜索|查阅|阅读)|(?:我|我们)(?:将|会).{0,10}(?:搜索|检索|阅读)|\b(?:can|could|should|will|plan to|need to)\s+(?:search|read|review|look|find)/i.test(clause)).join('；');
    if(!positive)continue;
    const searchClaim=/(?:已(?:经)?|正在|刚刚|本轮|我(?:们)?).{0,16}(?:检索|搜索|查到|查阅|搜到|找到.{0,8}(?:文献|论文))|(?:检索|搜索)(?:已经|已)(?:完成|开始)|\b(?:I|we)\s+(?:(?:have|have already|already|just)\s+)?(?:searched|looked up|found.{0,30}(?:papers|studies|literature))|\b(?:I've|we've)\s+(?:searched|found.{0,30}(?:papers|studies|literature))|\b(?:search|literature search)\s+(?:has\s+)?(?:started|completed)|\b(?:I am|we are)\s+searching/i.test(positive);
    const attempt=/(?:尝试|试着|attempted|tried)/i.test(positive);
    const online=/(?:联网|网上|在线|网络|数据库|online|web|database|Google Scholar|Crossref|OpenAlex)/i.test(positive);
    const successful=execution.onlineCompleted+(online?0:execution.localCompleted);
    if(searchClaim&&(attempt?execution.onlineAttempts+execution.localAttempts===0:successful===0))issues.push({sentence,kind:'search'});
    const readClaim=/(?:已(?:经)?|正在|我(?:们)?|本轮).{0,12}(?:阅读全文|读完|通读|阅读了.{0,8}(?:论文|文献)|阅读.{0,8}全文)|\b(?:I|we)\s+(?:(?:have|already)\s+)?(?:read|reviewed)\s+(?:the\s+)?(?:full[- ]text|papers?)|\b(?:I've|we've)\s+(?:read|reviewed)\s+(?:the\s+)?full[- ]text/i.test(positive);
    const completeTextClaim=/阅读全文|读完|通读|\bfull[- ]text\b/i.test(positive);
    if(readClaim&&(!execution.pagesRead||completeTextClaim&&!(execution.verifiedFullTextDocuments>0)))issues.push({sentence,kind:'reading'});
  }
  return issues;
}

export function withoutUnsupportedSearchClaims(value,execution,language='zh') {
  let result=String(value||'');
  for(const {sentence} of searchClaimIssues(result,execution))result=result.replace(sentence,'');
  return result.trim()||(language==='en'?'No verified retrieval result is available for this reply.':'本轮尚无可核验的检索结果。');
}

export function searchExecutionNotice(execution,language='zh') {
  if(execution.onlineCompleted)return null;
  const local=execution.localCompleted>0;
  if(execution.status==='failed'||execution.status==='unavailable')return language==='en'
    ? `Online literature search was unavailable.${local?' Only project materials were searched.':''}`
    : `本轮在线文献检索未成功。${local?'已检索项目内材料。':''}`;
  if(execution.status==='disabled')return language==='en'
    ? `Online search was off for this request.${local?' Only project materials were searched.':''}`
    : `本轮未开启在线检索。${local?'已检索项目内材料。':''}`;
  return null;
}
