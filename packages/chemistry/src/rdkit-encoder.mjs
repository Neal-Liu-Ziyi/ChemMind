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
