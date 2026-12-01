import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const packageRoot = new URL('../', import.meta.url);
const repositoryRoot = new URL('../../../', import.meta.url);
const sources = [
  ['packages/chemistry/src/rdkit-encoder.mjs', 'dist/rdkit-encoder.mjs'],
  ['packages/modeling/src/index.mjs', 'dist/modeling/index.mjs'],
  ['packages/modeling/src/modeling-dataset.mjs', 'dist/modeling/modeling-dataset.mjs'],
  ['packages/modeling/src/baseline-ml.mjs', 'dist/modeling/baseline-ml.mjs'],
  ['packages/modeling/src/bayesian-optimization.mjs', 'dist/modeling/bayesian-optimization.mjs'],
  ['packages/modeling/src/bayesian_optimization.py', 'dist/modeling/bayesian_optimization.py'],
  ['apps/api/src/services/recommendation-policy.mjs', 'vendor/priority/recommendation-policy.mjs'],
  ['apps/api/src/services/recommendation-continuous.mjs', 'vendor/priority/recommendation-continuous.mjs'],
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestUrl = new URL('dist/vendor-manifest.json', packageRoot);
const manifest = [];
for (const [source, destination] of sources) {
  let bytes;
  try { bytes = await readFile(new URL(source, repositoryRoot)); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // An npm archive includes these built copies and needs no parent checkout.
    const bundledManifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
    for (const item of bundledManifest.files) {
      const bundled = await readFile(new URL(item.destination, packageRoot));
      if (hash(bundled) !== item.sha256) throw new Error(`Bundled source checksum mismatch: ${item.destination}`);
    }
    process.exit(0);
  }
  const target = new URL(destination, packageRoot);
  await mkdir(new URL('./', target), {recursive: true});
  await writeFile(target, bytes);
  manifest.push({source, destination, sha256: hash(bytes)});
}
await writeFile(manifestUrl, JSON.stringify({files: manifest, note: 'Generated from the platform sources; do not edit these copies.'}, null, 2) + '\n');
