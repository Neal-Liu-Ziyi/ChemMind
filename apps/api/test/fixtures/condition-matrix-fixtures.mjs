// Synthetic software fixture only; not an experimental recommendation.
export const parameter=(field,value,unit='')=>({field,value:String(value),unit,basis:'transfer-proposal',sourceId:'',quote:'',rationale:'Synthetic test proposal; not an observed result.'});
export function matrixFixture(){
 const p=parameter;
 return {rationale:'Synthetic factorial fixture',gaps:[],matrices:[{
  candidateRef:'C1',hypothesisRefs:['H1'],purpose:'Separate solvent and temperature effects',
  baseline:[p('amount',0.1,'mmol'),p('substrate1Equivalents',1,'equiv'),p('substrate2Equivalents',2,'equiv'),p('catalyst','none'),p('solventVolume',1,'mL'),p('time',2,'h'),p('atmosphere','air'),p('workup','Quench and isolate by chromatography'),p('measurement','Calibrated HPLC')],
  axes:[{name:'Solvent',levels:[{id:'s1',label:'ethanol',parameters:[p('solvent','ethanol')]},{id:'s2',label:'acetonitrile',parameters:[p('solvent','acetonitrile')]}]},{name:'Temperature',levels:[40,50,60].map(n=>({id:`t${n}`,label:`${n} °C`,parameters:[p('temperature',n,'°C')]}))}],
  combinations:['s1','s2'].flatMap(s=>[40,50,60].map(n=>({levelIds:[s,`t${n}`],compatible:true,reason:'Synthetic compatibility decision for testing.'}))),
  constraints:[{constraint:'温度不超过 80 °C',status:'satisfied',reason:'Below the limit'}],prerequisites:[]
 }]};
}
