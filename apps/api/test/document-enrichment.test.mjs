import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyDocumentEnrichment,applyDocumentEnrichment,linkFormulaDefinitions} from '../src/services/document-enrichment-policy.mjs';
const block=(id,kind,text='')=>({id,kind,content:{text,assets:[{filename:`asset-${id}.png`}]},locators:[{pageNumber:1}]});
test('publisher decorations are removed but captioned science figures are protected',()=>{
 const blocks=[block('1','figure'),block('2','figure'),block('3','paragraph','Yan Zhou a , Shengli Niu a , Jing Li b'),block('4','paragraph','Department of Chemistry, Example University')];
 const links=[{to_block_id:'2',relation:'caption_of'}];
 const result=classifyDocumentEnrichment(blocks,links,{'asset-1.png':'ELSEVIER','asset-2.png':'Elsevier catalyst figure'});
 assert.deepEqual(result.removedBlocks.map(b=>b.blockId),['1']);assert.equal(result.metadata.authors.length,1);assert.equal(result.metadata.affiliations.length,1);
 const view=applyDocumentEnrichment({blocks,links,issues:[],summary:{}},{metadata:result.metadata,removed_blocks:result.removedBlocks});
 assert.deepEqual(view.blocks.map(b=>b.id),['2']);assert.equal(blocks.length,4);
});
test('unknown image text and later-page plots are not deleted',()=>{
 const later={...block('2','figure'),locators:[{pageNumber:5}]};
 assert.equal(classifyDocumentEnrichment([block('1','figure'),later],[],{'asset-1.png':'Conversion 90%','asset-2.png':'Elsevier'}).removedBlocks.length,0);
});
test('formula variables link to exact definition text without inventing an absent definition',()=>{
 const quote='where Ain and Aout are acid values of the original and the esterified acid, respectively.';
 const result=linkFormulaDefinitions('\\eta = \\frac { A _ { i n } - A _ { o u t } } { A _ { i n } } \\times 1 0 0 \\%',[{blockId:'where',text:quote,locators:[{pageNumber:3}]}]);
 assert.deepEqual(result.variableDefinitions[0].symbols,['A_in','A_out']);assert.equal(result.variableDefinitions[0].quote,quote);assert.deepEqual(result.unresolvedSymbols,['eta']);
});
