import {encodeMolecule,depictMolecule} from '@auto-r/chemistry';
export const MOLECULAR_IMAGE_PROFILE='molparser-mobile-10017d8-moldet-88b3836-cpu-consistency-v2';
export async function validateMolecularPredictions(output,{requireConsistency=false}={}){
 if(!output||!Array.isArray(output.predictions)||output.predictions.length>16)throw new Error('Invalid molecule recognition output');
 if(requireConsistency&&output.consistencyRequested!==true)throw new Error('Missing orientation comparison');
 const molecules=[];
 for(const p of output.predictions){
  if(typeof p.raw!=='string'||p.raw.length>8000||!Array.isArray(p.bbox)||p.bbox.length!==4||p.bbox.some(n=>!Number.isFinite(n)||n<0||n>1)||p.bbox[0]>=p.bbox[2]||p.bbox[1]>=p.bbox[3])throw new Error('Invalid molecule crop binding');
  const parts=p.raw.trim().split('<sep>'),base=parts[0],extensions=parts.slice(1).join('<sep>').trim(),concrete=!p.truncated&&!p.unknownTokens&&!extensions&&!base.includes('*')&&!base.includes('>')&&!/[<>]/.test(base);
  const encoded=concrete?await encodeMolecule(base):null;
  const parsed=encoded?.status==='validated';
  let consistency='not-checked',alternateCanonicalSmiles=null;
  if(output.consistencyRequested){
   if(typeof p.alternateRaw!=='string'||p.alternateRaw.length>8000)throw new Error('Missing orientation comparison');
   const extra=p.alternateRaw.trim().split('<sep>'),simple=!p.alternateTruncated&&!p.alternateUnknownTokens&&!extra.slice(1).join('<sep>').trim()&&!/[*>]/.test(extra[0]);
   const alternate=simple?await encodeMolecule(extra[0]):null;alternateCanonicalSmiles=alternate?.status==='validated'?alternate.canonicalSmiles:null;
   consistency=parsed&&alternateCanonicalSmiles?encoded.canonicalSmiles===alternateCanonicalSmiles?'agrees':'disagrees':'unresolved';
  }
  molecules.push({raw:p.raw,rawSmiles:concrete?base:null,canonicalSmiles:parsed?encoded.canonicalSmiles:null,svg:parsed?await depictMolecule(encoded.canonicalSmiles):null,bbox:p.bbox,detectorConfidence:Number.isFinite(p.detectorConfidence)?p.detectorConfidence:null,status:p.truncated?'truncated':extensions||base.includes('*')?'extended-or-markush-unresolved':parsed&&['disagrees','unresolved'].includes(consistency)?'orientation-unstable':parsed?'parsed-candidate':'invalid',consistency,alternateRaw:p.alternateRaw||null,alternateCanonicalSmiles,reviewStatus:'unreviewed',validationScope:'syntax and orientation sensitivity only; matching predictions do not verify image identity or reaction roles'});
 }
 return {profile:MOLECULAR_IMAGE_PROFILE,model:output.model,revision:output.revision,device:output.device,license:output.license,runtime:output.runtime,molecules,omittedDetections:output.omittedDetections||0,scope:'Local detected molecule crops and model transcriptions; not verified image identity, reaction pairing or experimental evidence.',formalRecordsWritten:false};
}
