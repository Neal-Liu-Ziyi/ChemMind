import * as repo from '../repositories/recommendation-repository.mjs';
import {parseProcurementFile,PROCUREMENT_COLUMNS} from '../services/procurement-import.mjs';
import {fetchProductOffers,fetchCurrencyRates,discoverSupplierOffers} from '../services/procurement-online.mjs';
import {parseQuotationText} from '../services/procurement-extraction.mjs';
import {createQuoteModelExtractor} from '../services/procurement-model.mjs';
import {compareSupplierOffers} from '../services/procurement-comparison.mjs';
import {recommendationCsv} from '../services/recommendation-policy.mjs';
import {CONTINUOUS_DIMENSIONS as PRIORITY_DIMENSIONS} from '../services/recommendation-continuous.mjs';
import {recommendationEvaluation,observationCsv} from '../services/recommendation-evaluation.mjs';
import {recommendationCompoundSummary,compoundSummaryCsv} from '../services/recommendation-chemistry.mjs';
import {prepareCostRequirements,procurementNextSteps} from '../services/recommendation-cost.mjs';
import {getReactionCollection,bindRecommendationContext} from '../repositories/reaction-collection-repository.mjs';
import {collectionCsv} from '../services/reaction-candidate-collection.mjs';
import {createRecommendationAssembly,listRecommendationAssemblies,getRecommendationAssembly,generateRecommendationAssembly} from '../repositories/recommendation-assembly-repository.mjs';
import {suggestedRecommendationIds} from '../services/recommendation-assembly.mjs';
import {researchSchemeWorkbook} from '../services/research-scheme-workbook.mjs';

export async function handleRecommendationRoutes(req,res,url,{json,readBody,readBinaryBody}){
 readBody=async request=>JSON.parse((await readBinaryBody(request,4*1024*1024)).toString('utf8')||'{}');
 const pathname=url.pathname;
 const assemblyRoute=pathname.match(/^\/api\/projects\/([^/]+)\/recommendation-assemblies\/([^/]+)(?:\/(export|generate))?$/);
 if(assemblyRoute?.[3]==='generate'){
  if(req.method!=='POST')throw new Error('生成方案需要明确提交。');
  return json(res,202,await generateRecommendationAssembly(decodeURIComponent(assemblyRoute[1]),decodeURIComponent(assemblyRoute[2]),await readBody(req)));
 }
 if(assemblyRoute&&req.method==='GET'){
  const run=await getRecommendationAssembly(decodeURIComponent(assemblyRoute[1]),decodeURIComponent(assemblyRoute[2]));
  if(!assemblyRoute[3])return json(res,200,run);
  const bytes=await researchSchemeWorkbook(run);
  res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="selected-experiments-${run.id}.xlsx"`,'Cache-Control':'no-store'});res.end(bytes);return true;
 }
 const collectionRoute=pathname.match(/^\/api\/projects\/([^/]+)\/recommendation-collections\/([^/]+)(?:\/(export|assemble|context))?$/);
 if(collectionRoute){
  const projectId=decodeURIComponent(collectionRoute[1]),anchorId=decodeURIComponent(collectionRoute[2]);
  if(collectionRoute[3]==='assemble'&&req.method==='POST')return json(res,201,await createRecommendationAssembly(projectId,anchorId,await readBody(req)));
  if(collectionRoute[3]==='context'&&req.method==='POST')return json(res,200,await bindRecommendationContext(projectId,anchorId,await readBody(req)));
  if(req.method!=='GET'||['assemble','context'].includes(collectionRoute[3]))throw new Error('不支持的推荐清单操作。');
  const collection=await getReactionCollection(projectId,anchorId,{scope:url.searchParams.get('scope')||'conversation'});
  if(!collectionRoute[3])return json(res,200,{...collection,suggestedIds:suggestedRecommendationIds(collection.scoringCandidates,collection.requestMessage),assemblies:await listRecommendationAssemblies(projectId,anchorId,collection.scope)});
  const asJson=url.searchParams.get('format')==='json';
  res.writeHead(200,{'Content-Type':asJson?'application/json':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="complete-recommendations.${asJson?'json':'csv'}"`,'Cache-Control':'no-store'});
  res.end(asJson?JSON.stringify(collection,null,2):collectionCsv(collection));return true;
 }
 const settings=pathname.match(/^\/api\/(?:projects\/([^/]+)\/)?procurement-settings$/);
 if(settings){const projectId=settings[1]?decodeURIComponent(settings[1]):null;if(req.method==='GET')return json(res,200,await repo.procurementSettings(projectId));if(req.method==='POST')return json(res,200,await repo.saveProcurementSettings(projectId,await readBody(req)));}
 const routes=pathname.match(/^\/api\/projects\/([^/]+)\/(procurement|recommendations)(?:\/([^/]+))?(?:\/([^/]+))?$/);if(!routes)throw new Error('不支持的评分／采购路径。');
 const [projectId,kind,id,operation]=routes.slice(1).map(v=>v?decodeURIComponent(v):v);
 if(kind==='procurement'){
  if(!id&&req.method==='GET')return json(res,200,{...(await repo.procurementSettings(projectId)),quotes:await repo.listQuotes(projectId),columns:PROCUREMENT_COLUMNS});
  if(id==='template'&&req.method==='GET'){await repo.procurementSettings(projectId);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="procurement-template.csv"'});res.end('\uFEFF'+PROCUREMENT_COLUMNS.join(',')+'\r\n');return true;}
  if(id==='import'&&req.method==='POST'){const filename=url.searchParams.get('filename')||'quotes.csv',bytes=await readBinaryBody(req,10*1024*1024);await repo.procurementSettings(projectId);const preview=await parseProcurementFile(filename,bytes);return json(res,201,await repo.saveImport(projectId,filename,bytes,preview));}
  if(id==='confirm'&&req.method==='POST'){const body=await readBody(req);return json(res,201,{quotes:await repo.confirmImport(projectId,body.importId,body.rows)});}
  if(id==='file'&&operation&&req.method==='GET'){const file=await repo.procurementImport(projectId,operation);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${file.filename.replace(/[^a-zA-Z0-9._-]/g,'_')}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,'Cache-Control':'no-store'});res.end(file.contents);return true;}
  if(id==='quotes'&&req.method==='POST'){const body=await readBody(req);return json(res,201,{quotes:await repo.saveQuotes(projectId,body.rows,{source:{kind:'researcher-entry'},replaceIds:body.replaceIds||[]})});}
  if(id==='paste'&&req.method==='POST'){
   await repo.procurementSettings(projectId);const body=await readBody(req),preview=parseQuotationText(body.text,{url:body.url||''});
   return json(res,201,await repo.saveImport(projectId,'pasted-quotation.txt',Buffer.from(body.text),preview));
  }
  if(id==='lookup'&&req.method==='POST'){
   const {settings}=await repo.procurementSettings(projectId),body=await readBody(req),identity=String(body.identity||'').trim();
   if(!identity||identity.length>200)throw new Error('请输入 CAS 或试剂名称（最多 200 字符）。');
   if(!settings.country)throw new Error('请先设置实验室国家／地区。');
   // Clicking lookup authorizes this query only; it does not change background lookup preferences.
   const result=await discoverSupplierOffers(/^\d[\d-]+$/.test(identity)?{cas:identity}:{name:identity},{...settings,onlineQuotes:true},{extract:createQuoteModelExtractor(projectId)});
   return json(res,200,await repo.saveImport(projectId,'supplier-lookup.json',Buffer.from(JSON.stringify({identity,...result})),{...result,requiresReview:true,origin:'supplier-lookup',errors:result.rows.map((r,i)=>`第 ${i+1} 行：${r.issue||'请核对规格'}`)}));
  }
  if(id==='online'&&req.method==='POST'){
   const {settings}=await repo.procurementSettings(projectId),body=await readBody(req);let extraction={issues:[],modelCalls:[]};
   const rows=await fetchProductOffers(body.url,{signal:AbortSignal.timeout(120000),extract:createQuoteModelExtractor(projectId),onModelResult:r=>{extraction=r;}});
   const preview={rows,comparison:compareSupplierOffers(rows,settings),modelCalls:extraction.modelCalls,errors:[...rows.map((r,i)=>`第 ${i+1} 行：${r.issue}`),...extraction.issues],requiresReview:true,origin:'public-product-page'};
   return json(res,200,await repo.saveImport(projectId,'public-offers.json',Buffer.from(JSON.stringify(preview)),preview));
  }
  if(id==='fx'&&req.method==='POST'){await repo.procurementSettings(projectId);const body=await readBody(req);return json(res,200,{fx:await fetchCurrencyRates(body.from,body.to)});}
 }
 if(kind==='recommendations'){
  if(!id&&req.method==='GET')return json(res,200,{runs:await repo.recommendationHistory(projectId,url.searchParams.get('kind'),url.searchParams.get('originId')),rubric:PRIORITY_DIMENSIONS});
  if(!id&&req.method==='POST'){const body=await readBody(req);return json(res,202,await repo.enqueueRecommendation(projectId,body.kind,body.originId,body));}
  if(id){
   if(operation==='prices'&&req.method==='POST')return json(res,202,await repo.refreshRecommendationPrices(projectId,id,await readBody(req)));
   if(operation==='evaluation'&&req.method==='GET'){const run=await repo.getRecommendation(projectId,id);return json(res,200,recommendationEvaluation(run));}
   if(operation==='observations'&&req.method==='GET'){const run=await repo.getRecommendation(projectId,id);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="recommendation-observations.csv"','Cache-Control':'no-store'});res.end(observationCsv(run));return true;}
   if(!operation&&req.method==='GET'){const run=await repo.getRecommendation(projectId,id),prefs=await repo.procurementSettings(projectId),requirements=run.result?.requirements||await prepareCostRequirements(run.input);return json(res,200,{...run,chemicalSummary:await recommendationCompoundSummary(run),preparation:{requirements,nextSteps:procurementNextSteps(prefs.settings,{...run.result?.portfolio?.cost,requirementCount:requirements.length})}});}
   if(operation==='compounds'&&req.method==='GET'){const run=await repo.getRecommendation(projectId,id),summary=await recommendationCompoundSummary(run);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="recommended-compounds.csv"','Cache-Control':'no-store'});res.end(compoundSummaryCsv(summary));return true;}
   if(operation==='export'&&req.method==='GET'){const run=await repo.getRecommendation(projectId,id);if(url.searchParams.get('format')==='json'){res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="recommendation-audit.json"','Cache-Control':'no-store'});res.end(JSON.stringify({id:run.id,current:run.current,sourceWarning:run.sourceWarning,input:run.input,result:run.result,freeze:await repo.frozenRecommendationSnapshot(projectId,id),observations:run.observations,evaluation:recommendationEvaluation(run)},null,2));}else{res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="recommendation-scores.csv"','Cache-Control':'no-store'});res.end(recommendationCsv(run));}return true;}
   if(operation==='control'&&req.method==='POST')return json(res,200,await repo.controlRecommendation(projectId,id,(await readBody(req)).action));
   if(operation==='freeze'&&req.method==='POST')return json(res,201,await repo.freezeRecommendation(projectId,id,await readBody(req)));
   if(operation==='observations'&&req.method==='POST')return json(res,201,await repo.recordRecommendationObservation(projectId,id,await readBody(req)));
  }
 }
 throw new Error('不支持的评分／采购操作。');
}
