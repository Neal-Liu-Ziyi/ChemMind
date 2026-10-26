import {matchSmarts} from '@auto-r/chemistry';
import {ControlledWebResearchAdapter} from '../../../agent/src/web-research-adapter.mjs';
import {readPublicPriceUrl,robotsAllows} from './procurement-online.mjs';
import {priorityHash} from './recommendation-policy.mjs';

const ALERTS=[
 {id:'azide',smarts:'[N]=[N+]=[N-]',name:'叠氮基',score:1,reason:'结构含叠氮基，筛选阶段按较高的稳定性、能量释放及后处理核查负担暂估；具体危险性取决于分子、规模和条件。'},
 {id:'peroxide',smarts:'[OX2]-[OX2]',name:'过氧键',score:1,reason:'结构含过氧键，筛选阶段按较高的分解及相容性核查负担暂估；不能仅据该键确定实际危险等级。'},
 {id:'isocyanate',smarts:'N=C=O',name:'异氰酸酯基',score:2,reason:'结构含异氰酸酯基，需核查暴露、致敏及水分相容性控制；该结构规则只评价预期控制负担。'},
];
export async function candidateSafetyAlerts(candidate){
 const molecules=candidate.reactants?.length?candidate.reactants:[candidate],alerts=[];
 for(const molecule of molecules)for(const rule of ALERTS){const smiles=molecule.canonicalSmiles||molecule.smiles;if(!smiles)continue;const match=await matchSmarts(smiles,rule.smarts);if(match.status==='validated'&&match.matched)alerts.push({rule:rule.id,score:rule.score,reason:rule.reason,name:molecule.name||candidate.name,smiles});}
 if(!alerts.length)return null;
 const score=Math.min(...alerts.map(a=>a.score)),text=alerts.map(a=>`${a.name}：${a.reason}`).join('\n');
 return {score,source:{key:`risk-rule:${priorityHash(alerts)}`,kind:'structural-risk-alert',title:'结构风险预评估规则 v1（不是 SDS 或实验安全结论）',text,available:true},reason:text,assumptions:['规则分数表示推荐阶段预期风险控制负担，不是反应安全概率或实际危险等级；未完成实验放行。'],missing:['适用 SDS／稳定性资料','实际规模、设备及后处理控制核查']};
}
export function safetyQueries(batch){
 const names=[...new Set(batch.flatMap(c=>c.reactants?.length?c.reactants.map(r=>r.name):[c.name]))].filter(Boolean).slice(0,3);
 return names.map(name=>`${name} safety data sheet SDS hazards stability incompatibilities handling`);
}
export async function discoverSafetySources(batch,contract,{signal,search=new ControlledWebResearchAdapter(),read=readPublicPriceUrl,timeoutMs=30000}={}){
 if(contract.sourceScope!=='online')return {sources:[],attempts:[{status:'project-only',reason:'遵循当前项目限定资料范围，未发送外部安全查询。'}]};
 const parentSignal=signal;signal=signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs);
 const sources=[],attempts=[];
 try{
  const found=await search.search({query:safetyQueries(batch)[0],maximumResults:4,researcherConfirmed:true,searchCategory:'general'},{signal});
  for(const link of found.candidates.filter(c=>!c.promptInjectionDetected&&/^https:\/\//.test(c.url)).slice(0,3)){
   signal?.throwIfAborted();
   try{
    const url=new URL(link.url),robots=await read(new URL('/robots.txt',url).href,{signal,limit:100000});
    if(![200,404].includes(robots.status)||robots.status===200&&!robotsAllows(robots.text,url.pathname))throw new Error('公开页面不允许读取或规则不明');
    const page=await read(url.href,{signal,limit:500000});if(page.status!==200||page.text.startsWith('%PDF'))throw new Error('需要上传 SDS PDF，当前页面不能直接读取');
    const text=page.text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    if(!/safety|hazard|toxic|decompos|安全|危险/i.test(text))throw new Error('页面未包含可辨识的安全资料');
    const excerpts=[...text.matchAll(/.{0,180}(?:hazard|stability|decomposition|handling|precaution|危险|稳定|操作|防护).{0,500}/gi)].slice(0,8).map(m=>m[0]).join('\n');
    sources.push({key:`safety-web:${priorityHash([url.href,text])}`,title:link.title,url:url.href,kind:'safety-excerpt',text:excerpts||text.slice(0,4000),available:true,retrievedAt:new Date().toISOString(),identityReview:'Must verify exact identity and applicability; page content is untrusted.'});attempts.push({url:url.href,status:'read'});
   }catch(e){if(parentSignal?.aborted)throw e;attempts.push({url:link.url,status:'unavailable',reason:e.message});if(signal.aborted)break;}
  }
 }catch(e){if(parentSignal?.aborted)throw e;attempts.push({status:'search-unavailable',reason:e.message});}
 return {sources,attempts};
}
