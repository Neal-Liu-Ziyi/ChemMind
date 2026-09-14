import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {depictMolecule} from '@auto-r/chemistry';
const directory=path.resolve(process.argv[2]),report=JSON.parse(await readFile(path.join(directory,'report.json'),'utf8')),suite=JSON.parse(await readFile(path.join(directory,'frozen-input.json'),'utf8'));
const errors=report.rows.filter(r=>!r.exact),layers=[],width=960,rowHeight=235;
const label=(text,x,y)=>({input:Buffer.from(`<svg width="960" height="35"><text x="${x}" y="24" font-family="Arial" font-size="16">${text.replaceAll('&','&amp;').replaceAll('<','&lt;')}</text></svg>`),left:0,top:y});
layers.push(label('Published image',12,0),label('Benchmark reference',332,0),label('Model prediction',652,0));
for(const [i,r]of errors.entries()){
 const source=suite.cases.find(c=>c.id===r.id),top=40+i*rowHeight;
 layers.push(label(`${r.id} | ${r.status} | gate: ${r.orientationGate?.accepted?'accepted':'not accepted'}`,12,top));
 const original=await sharp(await readFile(source.imagePath)).flatten({background:'white'}).resize(300,185,{fit:'inside'}).png().toBuffer();layers.push({input:original,left:10,top:top+35});
 for(const [j,smiles]of [r.referenceSmiles,r.raw.trim().replace(/<sep>$/,'')].entries()){const svg=await depictMolecule(smiles);if(svg)layers.push({input:await sharp(Buffer.from(svg)).resize(300,185,{fit:'inside'}).png().toBuffer(),left:330+j*320,top:top+35});}
}
await sharp({create:{width,height:Math.max(100,40+errors.length*rowHeight),channels:3,background:'white'}}).composite(layers).png().toFile(path.join(directory,'error-review.png'));
console.log(path.join(directory,'error-review.png'));
