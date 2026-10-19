import initRDKitModule from "@rdkit/rdkit";

export const CHEMISTRY_ENCODING_PROFILE = "auto-r-rdkit-v1";
export const MORGAN_FINGERPRINT_RADIUS = 2;
export const MORGAN_FINGERPRINT_BITS = 2048;

const descriptorFields = Object.freeze({
  exactMolecularWeight: "exactmw",
  molecularWeight: "amw",
  cLogP: "CrippenClogP",
  topologicalPolarSurfaceArea: "tpsa",
  hydrogenBondDonors: "NumHBD",
  hydrogenBondAcceptors: "NumHBA",
  rotatableBonds: "NumRotatableBonds",
  heavyAtomCount: "NumHeavyAtoms",
  heteroatomCount: "NumHeteroatoms",
  ringCount: "NumRings",
  aromaticRingCount: "NumAromaticRings",
  fractionCsp3: "FractionCSP3",
});

let rdkitModulePromise;

async function loadRDKit() {
  if (!rdkitModulePromise) {
    rdkitModulePromise = initRDKitModule();
  }
  return rdkitModulePromise;
}

function selectDescriptors(rawDescriptors) {
  return Object.fromEntries(
    Object.entries(descriptorFields).map(([field, sourceField]) => {
      const value = Number(rawDescriptors[sourceField]);
      return [field, Number.isFinite(value) ? value : null];
    }),
  );
}

function invalidEncoding(rawSmiles, errorCode, errorMessage) {
  return {
    rawSmiles,
    status: "invalid",
    canonicalSmiles: "",
    descriptors: {},
    morganFingerprint: "",
    errorCode,
    errorMessage,
  };
}

export async function getChemistryToolkitInfo() {
  const rdkit = await loadRDKit();
  return {
    toolkit: "RDKit",
    toolkitVersion: rdkit.version(),
    encodingProfile: CHEMISTRY_ENCODING_PROFILE,
    fingerprintRadius: MORGAN_FINGERPRINT_RADIUS,
    fingerprintBits: MORGAN_FINGERPRINT_BITS,
  };
}

export async function compareMoleculeIdentity(referenceSmiles,predictedSmiles){
  const rdkit=await loadRDKit();
  const identity=value=>{
    let molecule,withoutStereo;
    try{
      if(!String(value||'').trim()||/[|*>]/.test(String(value||'')))return null;
      molecule=rdkit.get_mol(String(value||''));if(!molecule?.is_valid())return null;
      const canonicalSmiles=molecule.get_smiles(),json=JSON.parse(molecule.get_json());
      let hasStereo=false;
      for(const m of json.molecules){
        for(const atom of m.atoms){hasStereo ||= !!atom.stereo&&atom.stereo!=='unspecified';delete atom.stereo;}
        for(const bond of m.bonds){hasStereo ||= !!bond.stereo&&bond.stereo!=='unspecified';delete bond.stereo;delete bond.stereoAtoms;}
        for(const extension of m.extensions||[]){delete extension.cipCodes;delete extension.cipRanks;}
        delete m.stereoGroups;
      }
      // Preserve atom identity, isotope, charge, hydrogen counts, bond order and
      // disconnected components. Only stereochemical assignments are removed.
      withoutStereo=rdkit.get_mol(JSON.stringify(json));if(!withoutStereo?.is_valid())return null;
      let standardInchi=null;try{standardInchi=molecule.get_inchi()||null;}catch{}
      return {canonicalSmiles,connectivitySmiles:withoutStereo.get_smiles(),hasStereo,standardInchi};
    }catch{return null;}finally{molecule?.delete();withoutStereo?.delete();}
  };
  const reference=identity(referenceSmiles),prediction=identity(predictedSmiles);
  if(!reference)return {status:'invalid-reference',reference:null,prediction};
  if(!prediction)return {status:'invalid-prediction',reference,prediction:null};
  const exact=reference.canonicalSmiles===prediction.canonicalSmiles,connectivityExact=reference.connectivitySmiles===prediction.connectivitySmiles;
  return {status:exact?'exact':connectivityExact?'stereochemistry-mismatch':'structure-mismatch',exact,connectivityExact,standardInchiExact:!!reference.standardInchi&&reference.standardInchi===prediction.standardInchi,reference,prediction};
}

export async function depictMolecule(smiles){
  const rdkit=await loadRDKit();let molecule;
  try{molecule=rdkit.get_mol(smiles);if(!molecule?.is_valid())return null;const svg=molecule.get_svg(280,180);return svg.slice(svg.indexOf('<svg'));}
  finally{molecule?.delete();}
}

// Graph-family grouping, not a reactivity prediction or an exact Murcko scaffold.
// The heavy-atom 2-core retains rings and connecting paths. Acyclic compounds
// use their whole labelled graph so they do not collapse into one empty core.
export async function moleculeScaffoldSignature(smiles){
 const rdkit=await loadRDKit();let mol;
 try{
  mol=rdkit.get_mol(smiles);if(!mol?.is_valid())return null;
  const json=JSON.parse(mol.get_json()),parts=[];let cyclic=false;
  for(const m of json.molecules){
   const atoms=m.atoms.map(a=>({...json.defaults.atom,...a})),bonds=m.bonds.map(b=>({...json.defaults.bond,...b}));
   const heavy=new Set(atoms.map((a,i)=>a.z>1?i:-1).filter(i=>i>=0)),core=new Set(heavy);
   let changed=true;while(changed){changed=false;const leaves=[...core].filter(i=>bonds.filter(b=>b.atoms.includes(i)&&b.atoms.every(j=>core.has(j))).length<2);for(const i of leaves){core.delete(i);changed=true;}}
   const selected=core.size?core:heavy;cyclic ||= !!core.size;
   const edges=bonds.filter(b=>b.atoms.every(i=>selected.has(i)));
   let colors=new Map([...selected].map(i=>[i,`${atoms[i].z}:${atoms[i].chg}:${atoms[i].isotope||0}`]));
   // Canonical color ranks are independent of atom ordering. Include each
   // iteration's sorted signatures to reduce graph-family collisions.
   const levels=[];
   for(let round=0;round<4;round++){
    const signatures=new Map([...selected].map(i=>[i,JSON.stringify([colors.get(i),edges.filter(b=>b.atoms.includes(i)).map(b=>`${b.bo}:${colors.get(b.atoms.find(j=>j!==i))}`).sort()])]));
    const palette=[...new Set(signatures.values())].sort();levels.push([...signatures.values()].sort());colors=new Map([...signatures].map(([i,s])=>[i,String(palette.indexOf(s))]));
   }
   parts.push(JSON.stringify({atoms:selected.size,bonds:edges.length,levels}));
  }
  return {method:'labelled-heavy-graph-2core-wl4-v1',label:cyclic?'环及连接骨架分组':'无环重原子图分组',signature:parts.sort()};
 }finally{mol?.delete();}
}

const ELEMENT_SYMBOLS=('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' ');
export async function moleculeElementInventory(smiles){
 const rdkit=await loadRDKit();let mol;
 try{
  if(typeof smiles!=='string'||!smiles.trim()||smiles.length>2000||/[*>|]/.test(smiles))return null;
  mol=rdkit.get_mol(smiles);if(!mol?.is_valid())return null;
  const json=JSON.parse(mol.get_json()),defaults=json.defaults?.atom,counts=new Map(),isotopes=new Map();let charge=0;
  if(!defaults||!json.molecules?.length)return null;
  const add=(z,n=1)=>counts.set(z,(counts.get(z)||0)+n);
  for(const m of json.molecules)for(const atom of m.atoms){
   const a={...defaults,...atom};if(!Number.isInteger(a.z)||a.z<1||a.z>118||!Number.isInteger(a.impHs)||a.impHs<0)return null;
   add(a.z);if(a.impHs)add(1,a.impHs);charge+=a.chg;
   if(a.isotope){const key=`${a.z}:${a.isotope}`;isotopes.set(key,{atomicNumber:a.z,symbol:ELEMENT_SYMBOLS[a.z-1],massNumber:a.isotope,count:(isotopes.get(key)?.count||0)+1});}
  }
  return {canonicalSmiles:mol.get_smiles(),elements:[...counts].sort((a,b)=>a[0]-b[0]).map(([atomicNumber,count])=>({atomicNumber,symbol:ELEMENT_SYMBOLS[atomicNumber-1],count})),isotopes:[...isotopes.values()],formalCharge:charge};
 }catch{return null;}finally{mol?.delete();}
}

export async function auditReactionElementSources(reactants,product){
 const toolkit=await getChemistryToolkitInfo();
 const base={version:'reaction-element-sources-v1',toolkit,stoichiometry:'unspecified',atomMapping:'not-performed',conservation:'not-assessed',feasibility:'not-assessed',scope:'Heavy-element presence among listed reactants only. Counts describe one copy of each supplied molecule, not reaction stoichiometry. Hydrogen/proton sources, electrons, coefficients, byproducts, isotope provenance and atom mapping require separate checks.'};
 if(!Array.isArray(reactants)||!reactants.length||reactants.length>40)return {...base,status:'incomplete-structures',inputs:[],product:null,missingProductElements:[],untracedProductIsotopes:[]};
 const inputs=await Promise.all(reactants.map(moleculeElementInventory)),output=await moleculeElementInventory(product);
 if(inputs.some(i=>!i)||!output)return {...base,status:'incomplete-structures',inputs,product:output,missingProductElements:[],untracedProductIsotopes:[]};
 const supplied=new Set(inputs.flatMap(i=>i.elements.map(e=>e.atomicNumber))),labels=new Set(inputs.flatMap(i=>i.isotopes.map(e=>`${e.atomicNumber}:${e.massNumber}`)));
 const missingProductElements=output.elements.filter(e=>e.atomicNumber>1&&!supplied.has(e.atomicNumber));
 const untracedProductIsotopes=output.isotopes.filter(e=>!labels.has(`${e.atomicNumber}:${e.massNumber}`));
 return {...base,status:missingProductElements.length?'missing-element-source':'element-sources-present',inputs,product:output,missingProductElements,untracedProductIsotopes};
}

export async function encodeMolecule(rawSmiles) {
  const normalizedInput = String(rawSmiles ?? "").trim();
  if (!normalizedInput) {
    return invalidEncoding(
      normalizedInput,
      "SMILES_REQUIRED",
      "A non-empty SMILES value is required for structure encoding.",
    );
  }

  const rdkit = await loadRDKit();
  let molecule;

  try {
    molecule = rdkit.get_mol(normalizedInput);
    if (!molecule || !molecule.is_valid()) {
      return invalidEncoding(
        normalizedInput,
        "SMILES_PARSE_FAILED",
        "RDKit could not parse this SMILES value.",
      );
    }

    const canonicalSmiles = molecule.get_smiles();
    const descriptors = selectDescriptors(JSON.parse(molecule.get_descriptors()));
    const morganFingerprint = molecule.get_morgan_fp(
      JSON.stringify({
        radius: MORGAN_FINGERPRINT_RADIUS,
        len: MORGAN_FINGERPRINT_BITS,
      }),
    );

    if (!/^[01]+$/.test(morganFingerprint) || morganFingerprint.length !== MORGAN_FINGERPRINT_BITS) {
      throw new Error("RDKit returned an unexpected Morgan fingerprint representation.");
    }

    return {
      rawSmiles: normalizedInput,
      status: "validated",
      canonicalSmiles,
      descriptors,
      morganFingerprint,
      errorCode: "",
      errorMessage: "",
    };
  } catch (error) {
    return invalidEncoding(
      normalizedInput,
      "STRUCTURE_ENCODING_FAILED",
      error instanceof Error ? error.message : "Structure encoding failed.",
    );
  } finally {
    molecule?.delete();
  }
}

export async function encodeReaction(components) {
  const toolkit = await getChemistryToolkitInfo();
  const encodedComponents = await Promise.all(
    components.map(async (component, position) => ({
      position,
      role: component.role,
      name: String(component.name ?? "").trim(),
      ...(component.smiles
        ? await encodeMolecule(component.smiles)
        : {
            rawSmiles: "",
            status: "not_provided",
            canonicalSmiles: "",
            descriptors: {},
            morganFingerprint: "",
            errorCode: "",
            errorMessage: "",
          }),
    })),
  );

  const invalidComponents = encodedComponents.filter((component) => component.status === "invalid");
  const structuresByRole = new Map();
  for (const component of encodedComponents) {
    if (component.status !== "validated") continue;
    const structures = structuresByRole.get(component.role) ?? [];
    structures.push(component.canonicalSmiles);
    structuresByRole.set(component.role, structures);
  }

  const reactionSide = (roles) => roles
    .flatMap((role) => structuresByRole.get(role) ?? [])
    .sort((left, right) => left < right ? -1 : left > right ? 1 : 0)
    .join(".");

  const status = invalidComponents.length ? "invalid" : "validated";
  return {
    ...toolkit,
    status,
    canonicalReactionSmiles: status === "validated"
      ? `${reactionSide(["reactant"])}>${reactionSide(["reagent", "catalyst", "ligand", "base", "additive", "solvent"])}>${reactionSide(["product"])}`
      : "",
    encodedComponentCount: encodedComponents.filter((component) => component.status === "validated").length,
    invalidComponentCount: invalidComponents.length,
    errorSummary: invalidComponents.length
      ? `${invalidComponents.length} component structure${invalidComponents.length === 1 ? "" : "s"} could not be encoded.`
      : "",
    components: encodedComponents,
  };
}

export function tanimotoSimilarity(leftFingerprint, rightFingerprint) {
  const left = String(leftFingerprint || "");
  const right = String(rightFingerprint || "");
  if (!left || left.length !== right.length || !/^[01]+$/.test(left) || !/^[01]+$/.test(right)) throw new Error("Tanimoto fingerprints must be equal-length bit strings");
  let intersection = 0;
  let union = 0;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] === "1" && right[index] === "1") intersection += 1;
    if (left[index] === "1" || right[index] === "1") union += 1;
  }
  return union ? intersection / union : 1;
}

export function rankMorganFingerprints({ queryFingerprint, candidates = [], maxResults = 20, minScore = 0 }) {
  if (!Array.isArray(candidates) || candidates.length > 10000 || !Number.isInteger(maxResults) || maxResults < 1 || maxResults > 200 || !Number.isFinite(Number(minScore)) || Number(minScore) < 0 || Number(minScore) > 1) throw new Error("Morgan ranking input is invalid");
  return candidates
    .flatMap((candidate) => {
      try {
        const score = tanimotoSimilarity(queryFingerprint, candidate.morganFingerprint);
        return score >= Number(minScore) ? [{ ...candidate, score }] : [];
      } catch {
        return [];
      }
    })
    .sort((left, right) => right.score - left.score || String(left.id).localeCompare(String(right.id)))
    .slice(0, maxResults)
    .map((candidate, index) => ({ ...candidate, rank: index + 1 }));
}

export async function matchSmarts(rawSmiles, rawSmarts) {
  const smiles = String(rawSmiles || "").trim();
  const smarts = String(rawSmarts || "").trim();
  if (!smiles || !smarts) return { status: "invalid", matched: false, atomIndices: [], bondIndices: [], errorCode: "STRUCTURE_QUERY_REQUIRED" };
  const rdkit = await loadRDKit();
  let molecule;
  let query;
  try {
    molecule = rdkit.get_mol(smiles);
    query = rdkit.get_qmol(smarts);
    if (!molecule?.is_valid() || !query?.is_valid()) return { status: "invalid", matched: false, atomIndices: [], bondIndices: [], errorCode: "SMARTS_PARSE_FAILED" };
    const raw = molecule.get_substruct_match(query);
    const match = raw ? JSON.parse(raw) : null;
    return { status: "validated", matched: Boolean(match?.atoms?.length), atomIndices: match?.atoms || [], bondIndices: match?.bonds || [], errorCode: "" };
  } catch (error) {
    return { status: "invalid", matched: false, atomIndices: [], bondIndices: [], errorCode: "SMARTS_MATCH_FAILED", errorMessage: error instanceof Error ? error.message : "SMARTS matching failed" };
  } finally {
    molecule?.delete();
    query?.delete();
  }
}

function splitReactionSmiles(value) {
  const parts = String(value || "").trim().split(">");
  if (parts.length !== 3 || !parts[0] || !parts[2]) return null;
  return {
    reactants: parts[0].split(".").map((item) => item.trim()).filter(Boolean),
    reagents: parts[1].split(".").map((item) => item.trim()).filter(Boolean),
    products: parts[2].split(".").map((item) => item.trim()).filter(Boolean)
  };
}

function splitReactionSmarts(value) {
  const parts = String(value || "").trim().split(">>");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return {
    reactantPatterns: parts[0].split(".").map((item) => item.trim()).filter(Boolean),
    productPatterns: parts[1].split(".").map((item) => item.trim()).filter(Boolean)
  };
}

async function matchPatternSide(smilesValues, patterns) {
  const matches = [];
  for (const [patternIndex, smarts] of patterns.entries()) {
    const moleculeMatches = [];
    for (const [moleculeIndex, smiles] of smilesValues.entries()) {
      const result = await matchSmarts(smiles, smarts);
      if (result.status === "invalid") {
        return { status: "invalid", errorCode: result.errorCode, matches: [] };
      }
      if (result.matched) {
        moleculeMatches.push({
          moleculeIndex,
          smiles,
          atomIndices: result.atomIndices,
          bondIndices: result.bondIndices
        });
      }
    }
    matches.push({ patternIndex, smarts, matched: moleculeMatches.length > 0, moleculeMatches });
  }
  return { status: "validated", matches };
}

export async function matchReactionPattern({ reactionSmiles, reactionSmarts } = {}) {
  const reaction = splitReactionSmiles(reactionSmiles);
  const pattern = splitReactionSmarts(reactionSmarts);
  if (!reaction || !pattern || pattern.reactantPatterns.length > 50 || pattern.productPatterns.length > 50
    || reaction.reactants.length > 100 || reaction.products.length > 100) {
    return {
      status: "invalid",
      matched: false,
      reactantMatches: [],
      productMatches: [],
      errorCode: "REACTION_PATTERN_REQUIRED",
      inferenceUsed: false
    };
  }
  const [reactantSide, productSide] = await Promise.all([
    matchPatternSide(reaction.reactants, pattern.reactantPatterns),
    matchPatternSide(reaction.products, pattern.productPatterns)
  ]);
  if (reactantSide.status === "invalid" || productSide.status === "invalid") {
    return {
      status: "invalid",
      matched: false,
      reactantMatches: [],
      productMatches: [],
      errorCode: reactantSide.errorCode || productSide.errorCode || "REACTION_PATTERN_MATCH_FAILED",
      inferenceUsed: false
    };
  }
  return {
    status: "validated",
    matched: reactantSide.matches.every((item) => item.matched)
      && productSide.matches.every((item) => item.matched),
    reactantMatches: reactantSide.matches,
    productMatches: productSide.matches,
    reagentCount: reaction.reagents.length,
    errorCode: "",
    inferenceUsed: false,
    atomMappingPerformed: false,
    transformationCenterInferred: false
  };
}
