// The generated copy is made from packages/chemistry at build/pack time.
// Runtime code never imports the platform or the parent repository.
let toolkitPromise;
async function toolkit() {
  toolkitPromise ??= import('../dist/rdkit-encoder.mjs').catch(error => {
    toolkitPromise = undefined;
    if (error.code === 'ERR_MODULE_NOT_FOUND') throw new Error('Chemistry bundle is missing. Run npm run build in services/mcp-analysis before using chemistry tools.');
    throw error;
  });
  return toolkitPromise;
}

const structure = {type: 'string', minLength: 1, maxLength: 2000};
const language = {type: 'string', enum: ['en', 'zh']};
const objectSchema = (properties, required) => ({type: 'object', properties: {...properties, language}, required, additionalProperties: false});
export const chemistryTools = [
  {
    name: 'chemistry_encode_molecule',
    description: 'Validate SMILES, canonicalize a molecule, calculate RDKit descriptors and a Morgan fingerprint; optionally return an SVG depiction. Structure validation is not reaction validation.',
    inputSchema: objectSchema({smiles: structure, includeDepiction: {type: 'boolean'}}, ['smiles']),
  },
  {
    name: 'chemistry_compare_identity',
    description: 'Compare exact molecular identity and connectivity separately, retaining stereochemical differences.',
    inputSchema: objectSchema({referenceSmiles: structure, predictedSmiles: structure}, ['referenceSmiles', 'predictedSmiles']),
  },
  {
    name: 'chemistry_similarity',
    description: 'Compute Morgan radius-2, 2048-bit Tanimoto similarity of two molecules. Similarity does not predict yield or reaction feasibility.',
    inputSchema: objectSchema({leftSmiles: structure, rightSmiles: structure}, ['leftSmiles', 'rightSmiles']),
  },
  {
    name: 'chemistry_match_smarts',
    description: 'Match a SMARTS substructure query to a molecule and return matched atom and bond indices.',
    inputSchema: objectSchema({smiles: structure, smarts: structure}, ['smiles', 'smarts']),
  },
  {
    name: 'chemistry_encode_reaction',
    description: 'Encode explicitly supplied reaction components and construct reaction SMILES by role; this does not predict missing products or validate feasibility.',
    inputSchema: objectSchema({components: {type: 'array', minItems: 1, maxItems: 100, items: {type: 'object', properties: {role: {type: 'string', enum: ['reactant', 'reagent', 'catalyst', 'ligand', 'base', 'additive', 'solvent', 'product']}, name: {type: 'string', maxLength: 300}, smiles: structure}, required: ['role'], additionalProperties: false}}}, ['components']),
  },
  {
    name: 'chemistry_match_reaction_pattern',
    description: 'Match supplied reactant/product SMARTS patterns. No atom mapping or reaction-center inference is performed.',
    inputSchema: objectSchema({reactionSmiles: {type: 'string', minLength: 1, maxLength: 12000}, reactionSmarts: {type: 'string', minLength: 1, maxLength: 12000}}, ['reactionSmiles', 'reactionSmarts']),
  },
  {
    name: 'chemistry_audit_reaction_elements',
    description: 'Check whether heavy elements in a product are present among listed input molecules. This is an element-source screen, not stoichiometric mass balance, atom mapping or feasibility validation.',
    inputSchema: objectSchema({reactants: {type: 'array', minItems: 1, maxItems: 40, items: structure}, product: structure}, ['reactants', 'product']),
  },
];

export async function callChemistry(name, args) {
  const chemistry = await toolkit();
  const metadata = await chemistry.getChemistryToolkitInfo();
  let result, files = [];
  switch (name) {
    case 'chemistry_encode_molecule': {
      result = {...metadata, ...await chemistry.encodeMolecule(args.smiles)};
      if (args.includeDepiction && result.status === 'validated') {
        const svg = await chemistry.depictMolecule(args.smiles);
        if (svg) files.push({name: 'molecule.svg', mediaType: 'image/svg+xml', text: svg});
      }
      break;
    }
    case 'chemistry_compare_identity':
      result = {...metadata, ...await chemistry.compareMoleculeIdentity(args.referenceSmiles, args.predictedSmiles)};
      break;
    case 'chemistry_similarity': {
      const left = await chemistry.encodeMolecule(args.leftSmiles), right = await chemistry.encodeMolecule(args.rightSmiles);
      result = {...metadata, status: left.status === 'validated' && right.status === 'validated' ? 'validated' : 'invalid', left, right, metric: 'Morgan-Tanimoto', similarity: left.status === 'validated' && right.status === 'validated' ? chemistry.tanimotoSimilarity(left.morganFingerprint, right.morganFingerprint) : null, inferenceUsed: false};
      break;
    }
    case 'chemistry_match_smarts':
      result = {...metadata, ...await chemistry.matchSmarts(args.smiles, args.smarts)};
      break;
    case 'chemistry_encode_reaction':
      result = await chemistry.encodeReaction(args.components);
      break;
    case 'chemistry_match_reaction_pattern':
      result = {...metadata, ...await chemistry.matchReactionPattern(args)};
      break;
    case 'chemistry_audit_reaction_elements':
      result = await chemistry.auditReactionElementSources(args.reactants, args.product);
      break;
    default: throw new Error('Unknown chemistry tool.');
  }
  return {result, files: [{name: 'result.json', mediaType: 'application/json', text: JSON.stringify(result, null, 2)}, ...files]};
}
