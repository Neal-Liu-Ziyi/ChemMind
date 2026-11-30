interface CategoryLabel {id:string;name:string;english?:string}

const chineseLabels:Record<string,string>={
  alcohols:'醇与酚',acids:'羧酸',amines:'胺与酰胺','n-heterocycles':'含氮杂环',
  sulfur:'含硫化合物',phosphorus:'含磷化合物',other:'其他潜在类别',
  'aryl-alkenes':'芳基烯烃','aliphatic-alkenes':'脂肪族烯烃','cyclic-alkenes':'环状烯烃',
  dienes:'共轭二烯','electron-poor-alkenes':'电子缺陷烯烃',
};

// Persisted labels can predate the current interface language. Use the
// supplied English label without changing the stored scientific record.
export function substrateCategoryLabel(category:CategoryLabel|undefined,language:'en'|'zh'){
  if(!category)return '';
  return language==='en'?(category.english?.trim()||category.name):(Object.hasOwn(chineseLabels,category.id)?chineseLabels[category.id]:category.name);
}

export function substrateScaffoldLabel(label:string|undefined,language:'en'|'zh'){
  if(language!=='en')return label||'';
  if(label==='环及连接骨架分组')return 'Ring and linker scaffold grouping';
  if(label==='无环重原子图分组')return 'Acyclic heavy-atom graph grouping';
  return label||'';
}

const englishDiagnostics:Record<string,string>={
  '名称与本地已知化合物结构不一致':'Name does not match the locally known molecular structure',
  '结构缺失、含通配符或无法解析':'Structure is missing, contains wildcards or cannot be parsed',
  '与本轮目标不符':'Outside the current research scope',
  '与固定组分或目标的适用关系待核实':'Applicability to the fixed components or target remains unverified',
  '结构未通过本类别规则检查':'Structure does not match the category rule',
  '骨架或指纹覆盖集中，需要优先查找不同核心结构':'Scaffold or fingerprint coverage is concentrated; prioritize different core structures',
  '部分候选缺少可解析的具体结构':'Some candidates lack a parseable concrete structure',
  '部分候选只有假设，缺少可核对的原文依据':'Some candidates are hypotheses without verifiable source passages',
  '已隔离偏离范围或结构类别不符的候选':'Candidates outside the scope or structural category have been excluded',
  '存在反对证据，需要人工审阅适用边界':'Contrary evidence requires review of its applicability',
  '项目原文检索失败':'Project full-text retrieval failed',
  '在线文献检索失败':'Online literature retrieval failed',
};

// Display-only equivalents of the service's known diagnostics. Never translate
// arbitrary researcher/model text, quotations, or the persisted scientific record.
export function substrateDiagnosticLabel(value:string|undefined,language:'en'|'zh'):string{
  const text=value||'';
  if(language!=='en')return text;
  if(Object.hasOwn(englishDiagnostics,text))return englishDiagnostics[text];
  const count=text.match(/^具体有效候选 (\d+)\/(\d+)；数量目标不是凑数配额$/);
  if(count)return `Eligible concrete candidates: ${count[1]}/${count[2]}; the target is not a quota`;
  const element=text.match(/^含已排除元素 ([A-Z][a-z]?)$/);
  if(element)return `Contains excluded element ${element[1]}`;
  if(text.startsWith('工具未完成：'))return `Tool did not complete: ${substrateDiagnosticLabel(text.slice(6),language)}`;
  return text;
}
