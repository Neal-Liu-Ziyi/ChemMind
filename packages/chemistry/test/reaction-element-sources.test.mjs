import test from 'node:test';
import assert from 'node:assert/strict';
import {moleculeElementInventory,auditReactionElementSources} from '../src/rdkit-encoder.mjs';
test('inventories preserve implicit hydrogen, isotope labels, charge and disconnected salts',async()=>{
 const ethanol=await moleculeElementInventory('CCO');assert.deepEqual(Object.fromEntries(ethanol.elements.map(e=>[e.symbol,e.count])),{H:6,C:2,O:1});
 const salt=await moleculeElementInventory('[NH4+].[Cl-]');assert.deepEqual(Object.fromEntries(salt.elements.map(e=>[e.symbol,e.count])),{H:4,N:1,Cl:1});assert.equal(salt.formalCharge,0);
 const labelled=await moleculeElementInventory('[13CH3]O');assert.deepEqual(labelled.isotopes,[{atomicNumber:6,symbol:'C',massNumber:13,count:1}]);
 assert.equal((await moleculeElementInventory('[2H]O[2H]')).isotopes[0].count,2);
 for(const invalid of ['', '*C','not-smiles','CC>>CO'])assert.equal(await moleculeElementInventory(invalid),null);
});
test('source absence is detected without pretending to solve stoichiometry, atom mapping or feasibility',async()=>{
 const missing=await auditReactionElementSources(['N'],'c1ccccc1');assert.equal(missing.status,'missing-element-source');assert.deepEqual(missing.missingProductElements.map(e=>e.symbol),['C']);
 const bromination=await auditReactionElementSources(['c1ccccc1'],'Brc1ccccc1');assert.deepEqual(bromination.missingProductElements.map(e=>e.symbol),['Br']);
 assert.equal((await auditReactionElementSources(['c1ccccc1','BrBr'],'Brc1ccccc1')).status,'element-sources-present');
 for(const [reactants,product] of [[['CCO'],'CCOCC'],[['CC(=O)O','CCO'],'CCOC(C)=O'],[['C=C'],'CC']]){const result=await auditReactionElementSources(reactants,product);assert.equal(result.status,'element-sources-present');assert.equal(result.conservation,'not-assessed');assert.equal(result.stoichiometry,'unspecified');assert.equal(result.feasibility,'not-assessed');}
 const isotope=await auditReactionElementSources(['CO'],'[13CH3]O');assert.equal(isotope.status,'element-sources-present');assert.equal(isotope.untracedProductIsotopes[0].massNumber,13);
 assert.equal((await auditReactionElementSources(['[13CH3]O'],'[13CH2]=O')).untracedProductIsotopes.length,0);
 assert.equal((await auditReactionElementSources([''],'CC')).status,'incomplete-structures');
});
