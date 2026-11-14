import test from 'node:test';
import assert from 'node:assert/strict';
import {rankConditionSources,selectConditionChunks,conditionSourceAssessment,usableConditionSource} from '../src/services/condition-evidence-policy.mjs';
import {prepareScreeningRows,prepareSchemeHypotheses} from '../src/services/research-scheme-policy.mjs';
import {source,candidate,request,contract,reasoningOutput,screeningRow} from './fixtures/research-scheme-fixtures.mjs';
const queries=['benzenesulfonyl azide styrene experimental procedure reaction conditions'];
test('chemical identity outranks numeric density; search matches never certify applicability',()=>{
 const irrelevant={title:'Radiofluorination',text:'General procedure: ester (0.2 mmol), catalyst (1 mol%), fluoride (3 equiv.) in DCM (2 mL), irradiated for 4 h at 25 °C.'};
 const relevant={title:'Sulfonyl azides and styrenes',text:'The reaction of benzenesulfonyl azide and styrene was investigated under visible light. Temperature and catalyst effects require further investigation.'};
 const ranked=rankConditionSources([irrelevant,relevant],queries);
 assert.equal(ranked[0].title,relevant.title);assert.equal(ranked[0].conditionRelevance.applicability,'unverified');
 assert.equal(conditionSourceAssessment({title:'Sulfonyl azides with alkynes',text:'Phenylacetylene was used.'},queries).applicability,'analogy-only');
 assert.equal(conditionSourceAssessment({title:'Sulfonylation of styrenes',text:'Sodium sulfinate was used.'},queries).applicability,'analogy-only');
});
test('author rows, SI catalogues and bibliography cannot become procedure evidence',()=>{
 for(const text of ['[a] B. Lipp, L.M.Kammer, Dr. M. Kücükdisli, A. Luque, J. Kühlborn, Dr. S. Pusch, Dr. D. Schollmeyer, Prof. Dr. T. Opatz','The Supporting Information is available free of charge on the ACS Publications website. General procedures, reaction optimizations and characterization (PDF)','(24) Nielsen, M.; Doyle, A. Deoxyfluorination with Sulfonyl Fluorides: Navigating Reaction Space. J. Am. Chem. Soc. 2018, 140, 5004.'])assert.equal(usableConditionSource({text}),false);
 const p={title:'Azide method',text:'General procedure: azide 0.1 mmol, styrene 0.2 mmol, MeCN 2 mL; the mixture was stirred at 25 °C for 16 h.'};
 assert.equal(rankConditionSources([p,{...p,key:'duplicate-pdf'}],queries).length,1);
});
test('condition selection does not replace a high-ranked complete procedure with a shorter caption to cover unrelated papers',()=>{
 const rows=Array.from({length:20},(_,i)=>({id:`C${i}`,document_id:`D${i}`,title:'Unrelated paper',retrieval_text:'The experiment was investigated in a different reaction and its properties were measured without these target reactants.',hybridRank:i+2}));
 rows.unshift({id:'method',document_id:'target',title:'Benzenesulfonyl azide styrene',retrieval_text:'General procedure: benzenesulfonyl azide (0.1 mmol) and styrene (0.2 mmol) were dissolved in MeCN (2 mL) and stirred for 16 h. '+ 'The proposed chemistry requires validation. '.repeat(12),hybridRank:1});
 assert.equal(selectConditionChunks(rows,queries,{maxTokens:500,maxChunks:10})[0].id,'method');
});
test('literal numeric quote from a flagged different reaction cannot be reported as current precedent',()=>{
 const analog={...source,conditionRelevance:{applicability:'analogy-only',limitations:['different substrate class']}};
 const hypotheses=prepareSchemeHypotheses(reasoningOutput,{sources:[analog],candidates:[candidate],request,runId:'R'}).hypotheses;
 const row=screeningRow();row.parameters[0]={field:'temperature',value:'60',unit:'°C',basis:'reported',sourceId:analog.id,quote:analog.text,rationale:'copied'};
 const [prepared]=prepareScreeningRows({rows:[row]},{sources:[analog],candidates:[candidate],hypotheses,modelReactions:[{candidateId:candidate.id}],contract,request});
 assert.equal(prepared.parameters.temperature.basis,'unknown');assert.match(prepared.warnings.join(' '),/不同反应体系/);
});
