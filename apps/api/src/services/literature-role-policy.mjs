// Preserve explicit grammatical role statements as source claims. Subject text
// is not a resolved molecular identity, and no experimental pairing is inferred.
export function explicitChemicalRoleStatements(text){
 const statements=[];
 const pattern=/(?:^|[.!?]\s+|[,;]\s*|\band\s+)([^,;.!?\n]{1,220}?)\s+(?:was|were|is|are)\s+(?:used|employed|applied)\s+as\s+(?:(?:a|an|the)\s+)?(catalysts?|solvents?|substrates?|reagents?|internal standards?)\b/gi;
 for(const match of text.matchAll(pattern)){
  const subject=match[1].trim();
  const brackets=[],closing={')':'(',']':'[','}':'{'};let unbalanced=false;
  for(const ch of subject){if('([{'.includes(ch))brackets.push(ch);else if(closing[ch]&&brackets.pop()!==closing[ch]){unbalanced=true;break;}}
  if(unbalanced||brackets.length)continue;
  if(!/[a-z]{2}/i.test(subject)||/^(?:and\b|including\b|they$|it$|these$|those$)/i.test(subject))continue;
  // Reject clauses embedded in a reported belief, denial or hypothetical.
  const prefix=text.slice(0,match.index);
  if(/\b(?:not|never|neither|if|unless|whether|could|would|might|may|believed|assumed|suggested|proposed)\b/i.test(prefix+subject)||/\b(?:was|were|is|are|using|performed|conducted|recorded|reported|showed|that)\b/i.test(subject))continue;
  const start=match.index+match[0].indexOf(match[1]),end=match.index+match[0].length;
  const analytical=/\b(?:NMR|spectra|spectroscopy|chromatography|HPLC|GC|calibration)\b/i.test(text),reaction=/\b(?:reaction|esterification|transesterification|synthesis|reactor)\b/i.test(text);
  statements.push({subjectText:subject,statedRole:match[2].toLowerCase().replace(/s$/,'').replace(' ','-'),quote:text.slice(start,end),startUtf16:start,endUtf16:end,usageContext:analytical?(reaction?'mixed':'analytical'):reaction?'reaction':'unresolved',identityStatus:'unresolved',reviewStatus:'unreviewed'});
 }
 return statements;
}
