import {validateMolecularEvaluationSuite,MOLECULAR_EVALUATION_VERSION} from './molecular-image-evaluation.mjs';
import {compareMoleculeIdentity} from '@auto-r/chemistry';
export async function validateMolecularEvaluationReport(suite,report){
 const fail=()=>{throw new Error('Molecular evaluation details do not support the summary');};
 const expected=validateMolecularEvaluationSuite(suite);
 if(report?.version!==MOLECULAR_EVALUATION_VERSION||report.suiteHash!==expected.suiteHash||report.total!==suite.cases.length||!Array.isArray(report.rows)||report.rows.length!==report.total||report.sourceKind!==suite.sourceKind||report.split!==suite.split||report.trainingOverlap!==suite.trainingOverlap)fail();
 const cases=new Map(suite.cases.map(c=>[c.id,c])),seen=new Set(),statuses=new Set(['exact','structure-mismatch','stereochemistry-mismatch','invalid-prediction','missing','truncated','unknown-token','unresolved-extension']);
 for(const row of report.rows){
  const reference=cases.get(row?.id);
  if(!reference||seen.has(row.id)||row.family!==reference.family||row.referenceSmiles!==reference.referenceSmiles||row.imageSha256!==reference.imageSha256||typeof row.raw!=='string'||row.raw.length>8000||!statuses.has(row.status))fail();seen.add(row.id);
  for(const key of ['exact','connectivityExact','parseable','referenceHasStereo'])if(typeof row[key]!=='boolean')fail();
  if(row.exact!==(row.status==='exact')||row.parseable!==['exact','structure-mismatch','stereochemistry-mismatch'].includes(row.status)||row.connectivityExact!==['exact','stereochemistry-mismatch'].includes(row.status))fail();
  if(row.comparison&&(row.comparison.status!==row.status||row.comparison.reference?.hasStereo!==row.referenceHasStereo||!!row.comparison.prediction!==row.parseable))fail();
  if(report.standardInchiExact!==undefined&&typeof row.standardInchiExact!=='boolean')fail();
  if(row.standardInchiExact&&!row.parseable)fail();
  const scored=['exact','structure-mismatch','stereochemistry-mismatch','invalid-prediction'].includes(row.status);
  const identity=await compareMoleculeIdentity(reference.referenceSmiles,scored?row.raw.trim().replace(/<sep>$/,''):reference.referenceSmiles);
  if(!identity.reference||identity.reference.hasStereo!==row.referenceHasStereo)fail();
  if(scored&&(identity.status!==row.status||(identity.exact===true)!==row.exact||(identity.connectivityExact===true)!==row.connectivityExact||!!identity.prediction!==row.parseable||report.standardInchiExact!==undefined&&(identity.standardInchiExact===true)!==row.standardInchiExact))fail();
  if(report.orientationGate){const gate=row.orientationGate;if(!gate||typeof gate.accepted!=='boolean'||gate.accepted!==(gate.status==='parsed-candidate'&&gate.consistency==='agrees'))fail();
   if(gate.accepted){if(!row.parseable||typeof gate.alternateRaw!=='string'||gate.alternateRaw.length>8000)fail();const agreement=await compareMoleculeIdentity(row.raw.trim().replace(/<sep>$/,''),gate.alternateRaw.trim().replace(/<sep>$/,''));if(agreement.status!=='exact')fail();}
  }
 }
 const count=predicate=>report.rows.filter(predicate).length,stereo=report.rows.filter(r=>r.referenceHasStereo);
 const totals={parseable:count(r=>r.parseable),exact:count(r=>r.exact),connectivityExact:count(r=>r.connectivityExact),stereoCases:stereo.length,stereoExact:stereo.filter(r=>r.exact).length,stereoOnlyErrors:count(r=>r.status==='stereochemistry-mismatch')};
 if(report.standardInchiExact!==undefined)totals.standardInchiExact=count(r=>r.standardInchiExact);
 if(Object.entries(totals).some(([key,value])=>report[key]!==value))fail();
 if(report.stereoTypes&&(report.stereoTypes.tetrahedral!==stereo.filter(r=>r.referenceSmiles.includes('@')).length||report.stereoTypes.doubleBond!==stereo.filter(r=>/[\\/]/.test(r.referenceSmiles)).length))fail();
 const families=[...new Set(suite.cases.map(c=>c.family))];
 if(!Array.isArray(report.families)||report.families.length!==families.length||new Set(report.families.map(f=>f.family)).size!==families.length)fail();
 for(const family of families){const found=report.families.find(f=>f.family===family),rows=report.rows.filter(r=>r.family===family);if(!found||found.cases!==rows.length||found.exact!==rows.filter(r=>r.exact).length)fail();}
 if(report.orientationGate){const totals={accepted:count(r=>r.orientationGate.accepted),exactAccepted:count(r=>r.orientationGate.accepted&&r.exact),incorrectAccepted:count(r=>r.orientationGate.accepted&&!r.exact),notAccepted:count(r=>!r.orientationGate.accepted),correctNotAccepted:count(r=>!r.orientationGate.accepted&&r.exact)};if(Object.entries(totals).some(([key,value])=>report.orientationGate[key]!==value))fail();}
 return expected;
}
