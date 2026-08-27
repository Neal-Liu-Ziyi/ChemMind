import { encodeMolecule } from "@auto-r/chemistry";

const solventNames = ["THF", "DMF", "DMSO", "MeCN", "acetonitrile", "toluene", "dioxane", "methanol", "ethanol", "water"];
const baseNames = ["K2CO3", "Cs2CO3", "Na2CO3", "NaOH", "KOH", "DIPEA", "triethylamine", "TEA", "DBU", "pyridine"];

function unique(values) {
  return [...new Set(values.filter(Boolean).map((value) => value.trim()))];
}

function matches(text, names) {
  return unique(names.filter((name) => new RegExp(`\\b${name.replace(/[+]/g, "\\+")}\\b`, "i").test(text)));
}

function firstCapture(text, pattern) {
  const match = text.match(pattern);
  return match?.[1]?.trim() || "";
}

function labeledCandidates(text, labels) {
  const pattern = new RegExp(`(?:${labels.join("|")})\\s*(?:is|are|:|=)?\\s*([^.;\\n]{2,160})`, "i");
  const value = firstCapture(text, pattern);
  return value ? [value] : [];
}

function extractYield(text) {
  const match = text.match(/(?:yield|conversion)[^\d]{0,30}(\d+(?:\.\d+)?)\s*%/i)
    || text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:yield|conversion)/i);
  return match ? Number(match[1]) : null;
}

function extractTemperature(text) {
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*°?\s*C\b/i);
  return match ? Number(match[1]) : null;
}

function extractDuration(text) {
  const match = text.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|min)\b/i);
  if (!match) return null;
  const value = Number(match[1]);
  return /min/i.test(match[2]) ? value / 60 : value;
}

function explicitSmiles(text, labels) {
  const pattern = new RegExp(`(?:${labels.join("|")})\\s*(?:SMILES)?\\s*[:=]\\s*([A-Za-z0-9@+\\-\\[\\]\\(\\)=#$\\\\/.]+)`, "i");
  return firstCapture(text, pattern);
}

export async function extractStructuredChemistry({ sourceSpan, sourceSpanId = `${sourceSpan.documentId}:p${sourceSpan.pageNumber}` }) {
  const text = String(sourceSpan.textContent || "");
  const substrateSmiles = explicitSmiles(text, ["substrate", "reactant", "starting material"]);
  const productSmiles = explicitSmiles(text, ["product"]);
  const structures = {};
  if (substrateSmiles) structures.substrate = await encodeMolecule(substrateSmiles);
  if (productSmiles) structures.product = await encodeMolecule(productSmiles);
  const solvents = matches(text, solventNames);
  const bases = matches(text, baseNames);
  const catalysts = labeledCandidates(text, ["catalyst", "catalysts"]);
  const ligands = labeledCandidates(text, ["ligand", "ligands"]);
  const unknowns = [];
  if (!substrateSmiles) unknowns.push("substrate-smiles");
  if (!productSmiles) unknowns.push("product-smiles");
  if (!catalysts.length) unknowns.push("catalyst");
  if (!ligands.length) unknowns.push("ligand");
  if (!solvents.length) unknowns.push("solvent");
  return {
    extractionVersion: "deterministic-chemistry-extraction-v1",
    sourceSpanId,
    documentId: sourceSpan.documentId,
    documentTitle: sourceSpan.documentTitle,
    pageNumber: sourceSpan.pageNumber,
    substrates: substrateSmiles ? [{ rawSmiles: substrateSmiles, encoding: structures.substrate }] : [],
    products: productSmiles ? [{ rawSmiles: productSmiles, encoding: structures.product }] : [],
    conditions: {
      catalysts,
      ligands,
      solvents,
      bases,
      temperatureC: extractTemperature(text),
      durationHours: extractDuration(text),
      reportedYieldPercent: extractYield(text)
    },
    unknowns,
    confidence: unknowns.length ? 0.35 : 0.85,
    extractionBasis: "pattern-matched-source-span",
    sourceQuote: text.replace(/\s+/g, " ").trim().slice(0, 800)
  };
}

