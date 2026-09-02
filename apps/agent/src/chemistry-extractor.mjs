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
  const pattern = new RegExp(`\\b(?:${labels.join("|")})\\b\\s*(?::|=)\\s*([^.;\\n]{2,160})`, "i");
  const value = firstCapture(text, pattern);
  return value ? [value] : [];
}

function extractYield(text) {
  const match = text.match(/(?:yield|conversion)[^\d]{0,30}(\d+(?:\.\d+)?)\s*%/i)
    || text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:yield|conversion)/i);
  if (!match) return null;
  const matchedText = text.slice(Math.max(0, Number(match.index || 0) - 40), Number(match.index || 0) + match[0].length);
  if (/[<>≤≥]|\b(?:less|greater|higher|lower|up to|at least|at most)\b/i.test(matchedText)) return null;
  return Number(match[1]);
}

function extractTemperature(text) {
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*°\s*C\b/i)
    || text.match(/(-?\d+(?:\.\d+)?)\s+C\b/i);
  return match ? Number(match[1]) : null;
}

function extractDuration(text) {
  const match = text.match(/(?:reaction\s+time|duration|stirred|heated|reacted|allowed\s+to\s+react|used)[^.;\n]{0,120}?(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|min)\b/i);
  if (!match) return null;
  const value = Number(match[1]);
  return /min/i.test(match[2]) ? value / 60 : value;
}

function explicitSmiles(text, labels) {
  const smilesToken = "([A-Za-z0-9@+\\-\\[\\]\\(\\)=#$\\\\/.]+)";
  const explicitLabel = new RegExp(`\\b(?:${labels.join("|")})\\b\\s+SMILES\\s*(?::|=)?\\s*${smilesToken}`, "i");
  const delimited = new RegExp(`\\b(?:${labels.join("|")})\\b\\s*(?:SMILES)?\\s*[:=]\\s*${smilesToken}`, "i");
  return firstCapture(text, explicitLabel) || firstCapture(text, delimited);
}

const mechanismPatterns = [
  ["kinetic-isotope-effect", /\b(?:kinetic isotope effect|KIE)\b/i],
  ["rate-law", /\b(?:rate law|reaction order|first[- ]order|second[- ]order|rate[- ]determining)\b/i],
  ["radical-trap", /\b(?:radical trap|TEMPO|radical clock)\b/i],
  ["intermediate", /\b(?:intermediate|resting state)\b/i],
  ["oxidative-addition", /\boxidative addition\b/i],
  ["transmetalation", /\btransmetall?ation\b/i],
  ["reductive-elimination", /\breductive elimination\b/i],
  ["isotope-labeling", /\b(?:isotope labelling|isotope labeling|deuterium labelling|deuterium labeling)\b/i]
];

function sourceSentences(text) {
  return String(text || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter(Boolean).slice(0, 500);
}

function mechanisticEvidence(text, sourceSpanId) {
  const evidence = [];
  for (const sentence of sourceSentences(text)) {
    const matched = mechanismPatterns.filter(([, pattern]) => pattern.test(sentence)).map(([kind]) => kind);
    if (!matched.length) continue;
    const inferred = /\b(?:suggests?|indicates?|supports?|consistent with|propos(?:e|ed)|may proceed|likely|plausible|we infer)\b/i.test(sentence);
    evidence.push({ kinds: matched, statement: sentence, exactQuote: sentence, sourceRefs: [sourceSpanId], evidenceBasis: inferred ? "inferred" : "reported", interpretationAuthority: inferred ? "source-author" : "observation-only" });
  }
  return evidence.slice(0, 50);
}

function visualLocators(text, sourceSpanId) {
  const locators = [];
  const pattern = /\b(Table|Figure|Fig\.?|Scheme)\s+([A-Za-z0-9.-]+)/gi;
  for (const match of text.matchAll(pattern)) locators.push({ type: /^table$/i.test(match[1]) ? "table" : /^scheme$/i.test(match[1]) ? "scheme" : "figure", label: `${match[1]} ${match[2]}`, exactQuote: match[0], sourceRefs: [sourceSpanId], contentInterpreted: false });
  return locators.slice(0, 50);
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
  const mechanismEvidence = mechanisticEvidence(text, sourceSpanId);
  const sourceVisualLocators = visualLocators(text, sourceSpanId);
  if (!mechanismEvidence.length) unknowns.push("mechanistic-evidence");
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
    mechanisticEvidence: mechanismEvidence,
    sourceVisualLocators,
    supportedResearchModes: ["reaction-optimization", "reaction-discovery", "mechanism"],
    imageContentInterpreted: false,
    unknowns,
    confidence: unknowns.length ? 0.35 : 0.85,
    extractionBasis: "pattern-matched-source-span",
    sourceQuote: text.replace(/\s+/g, " ").trim().slice(0, 800),
    limitations: ["Molecular structures in figures or schemes are not interpreted by OCR or deterministic text extraction.", "Mechanistic statements preserve reported versus source-author-inferred status and do not become formal mechanism facts automatically."]
  };
}
