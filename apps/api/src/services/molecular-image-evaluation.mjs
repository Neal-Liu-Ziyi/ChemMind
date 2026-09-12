import {compareMoleculeIdentity} from '@auto-r/chemistry';
import {scientificGraphHash} from './scientific-graph-policy.mjs';
export const MOLECULAR_EVALUATION_VERSION='molecular-image-evaluation-v1';
export function validateMolecularEvaluationSuite(suite){
 if(suite?.version!==MOLECULAR_EVALUATION_VERSION||!['development','held-out'].includes(suite.split)||!['synthetic','public-benchmark','researcher-reviewed'].includes(suite.sourceKind)||!['known-training','unknown','documented-disjoint'].includes(suite.trainingOverlap)||!Array.isArray(suite.cases)||!suite.cases.length||suite.cases.length>500)throw new Error('Invalid molecular evaluation suite');
 const ids=new Set();for(const c of suite.cases){if(typeof c.id!=='string'||!c.id||ids.has(c.id)||typeof c.family!=='string'||!c.family||typeof c.imagePath!=='string'||!/^[a-f0-9]{64}$/.test(c.imageSha256||'')||typeof c.referenceSmiles!=='string'||!c.referenceSmiles||c.referenceSmiles.length>2000||c.referenceSmiles.includes('*')||c.referenceSmiles.includes('<')||!c.source?.uri)throw new Error('Invalid or duplicate molecular evaluation case');ids.add(c.id);}
 return {suiteHash:scientificGraphHash(suite),independenceDeclared:suite.split==='held-out'&&suite.trainingOverlap==='documented-disjoint'&&suite.sourceKind!=='synthetic',independentAcceptanceEligible:false,acceptanceStatus:'requires-independent-provenance-and-quality-review'};
}
export async function evaluateMolecularImages(suite,{predict,verifyImage,backend=null,checkpoint=async()=>{}}){
 const validation=validateMolecularEvaluationSuite(suite),rows=[];
 // Validate every gold structure before any model call. Gold values never go
 // through the prediction adapter, even for an invalid reference.
 for(const c of suite.cases){const identity=await compareMoleculeIdentity(c.referenceSmiles,c.referenceSmiles);if(identity.status!=='exact')throw new Error(`Invalid reference structure in ${c.id}`);await verifyImage(c.imagePath,c.imageSha256);}
 for(let offset=0;offset<suite.cases.length;offset+=16){
  const batch=suite.cases.slice(offset,offset+16),request=batch.map(c=>({id:c.id,imagePath:c.imagePath,imageSha256:c.imageSha256}));
  const returned=await predict(request),prediction=Array.isArray(returned)?returned:returned?.predictions;
  if(backend&&scientificGraphHash(returned.backend)!==scientificGraphHash(backend))throw new Error('Prediction backend changed during evaluation');
  if(!Array.isArray(prediction)||prediction.some(p=>!batch.some(c=>c.id===p.id))||new Set(prediction.map(p=>p.id)).size!==prediction.length)throw new Error('Prediction identities do not match the evaluation batch');
  for(const c of batch){await verifyImage(c.imagePath,c.imageSha256);const p=prediction.find(p=>p.id===c.id),raw=typeof p?.raw==='string'?p.raw:'';let status,comparison;
   if(!p)status='missing';else if(p.truncated)status='truncated';else if(p.unknownTokens)status='unknown-token';else if(raw.split('<sep>').slice(1).join('<sep>').trim()||raw.includes('*'))status='unresolved-extension';else{comparison=await compareMoleculeIdentity(c.referenceSmiles,raw.replace(/<sep>$/,''));status=comparison.status;}
   const reference=comparison?.reference||(await compareMoleculeIdentity(c.referenceSmiles,c.referenceSmiles)).reference;
   rows.push({id:c.id,family:c.family,imageSha256:c.imageSha256,referenceSmiles:c.referenceSmiles,raw,status,exact:status==='exact',connectivityExact:comparison?.connectivityExact===true,parseable:!!comparison?.prediction,referenceHasStereo:reference.hasStereo,comparison:comparison||null});
  }
  await checkpoint({suiteHash:validation.suiteHash,completed:rows.length,rows:[...rows]});
 }
 const count=predicate=>rows.filter(predicate).length,stereo=rows.filter(r=>r.referenceHasStereo),families=[...new Set(rows.map(r=>r.family))].map(family=>{const group=rows.filter(r=>r.family===family);return {family,cases:group.length,exact:group.filter(r=>r.exact).length};});
 return {version:MOLECULAR_EVALUATION_VERSION,...validation,backend,backendVerified:!!backend,total:rows.length,parseable:count(r=>r.parseable),exact:count(r=>r.exact),connectivityExact:count(r=>r.connectivityExact),stereoCases:stereo.length,stereoExact:stereo.filter(r=>r.exact).length,stereoOnlyErrors:count(r=>r.status==='stereochemistry-mismatch'),families,rows,scope:'Per-image recognition on fixed crops. Connectivity comparison preserves isotope, charge and fragments; no detector or reaction-role accuracy is implied.'};
}
export function molecularEvaluationMarkdown(report){return ['# 本地分子图像识别开发评测','',`固定输入：${report.suiteHash}`,`案例 ${report.total}；可解析 ${report.parseable}；完整身份正确 ${report.exact}；忽略立体化学后正确 ${report.connectivityExact}。`,`带立体信息的案例 ${report.stereoCases}；完整正确 ${report.stereoExact}；仅立体化学错误 ${report.stereoOnlyErrors}。`,'',`参考结构 ${new Set(report.rows.map(r=>r.referenceSmiles)).size} 个；同一结构的图像变体不是独立样本。`,'这是开发回归，不是独立真实文献准确率。连接关系比较保留同位素、电荷及分离组分。','',...report.families.map(f=>`- ${f.family}: ${f.exact}/${f.cases}`),'','## 不完全正确的案例','',...report.rows.filter(r=>!r.exact).map(r=>`- ${r.id} (${r.family}): ${r.status}；参考 ${r.referenceSmiles}；输出 ${r.raw}`),''].join('\n');}
