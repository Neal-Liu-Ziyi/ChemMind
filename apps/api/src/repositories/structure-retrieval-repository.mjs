import { query } from "./database.mjs";

const iso = (value) => value == null ? null : new Date(value).toISOString();

export async function listProjectStructureCandidates({ projectId, informationCutoff, limit = 1000,componentIds=null },client={query}) {
  const boundedLimit = Math.min(5000, Math.max(1, Number(limit) || 1000));
  const result = await client.query(
    `SELECT
      encoding.id AS encoding_id, encoding.canonical_smiles, encoding.morgan_fingerprint,
      encoding.fingerprint_radius, encoding.fingerprint_bits, encoding.toolkit,
      encoding.toolkit_version, encoding.encoding_profile, encoding.created_at AS encoding_created_at,
      component.id AS component_id, component.role, component.name,
      reaction.id AS reaction_id, reaction.title AS reaction_title,
      reaction.available_to_system_at, reaction.source_evidence_id,evidence.evidence_basis,evidence.summary AS evidence_summary,evidence.provenance AS evidence_provenance
     FROM reaction_components component
     JOIN reaction_records reaction
       ON reaction.id = component.reaction_id AND reaction.project_id = component.project_id
     JOIN projects p ON p.id=component.project_id JOIN research_programs g ON g.id=p.program_id
     JOIN evidence_records evidence ON evidence.id=reaction.source_evidence_id AND evidence.project_id=p.id
     JOIN LATERAL(SELECT * FROM component_structure_encodings encoding WHERE encoding.component_id=component.id AND encoding.project_id=component.project_id ORDER BY encoding.created_at DESC,encoding.id DESC LIMIT 1) encoding ON TRUE
     WHERE component.project_id = $1
       AND ($4::text[] IS NULL OR component.id=ANY($4))
       AND encoding.status = 'validated'
       AND encoding.raw_smiles=component.smiles
       AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active'
       AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=evidence.id)
       AND reaction.available_to_system_at <= $2
       AND evidence.available_to_system_at <= $2
       AND NOT EXISTS (
         SELECT 1 FROM reaction_records successor
         WHERE successor.supersedes_reaction_id = reaction.id
           AND successor.available_to_system_at <= $2
       )
     ORDER BY component.id
     LIMIT $3`,
    [projectId, informationCutoff, boundedLimit,componentIds]
  );
  return result.rows.map((row) => ({
    id: row.component_id,
    encodingId: row.encoding_id,
    reactionId: row.reaction_id,
    reactionTitle: row.reaction_title,
    role: row.role,
    name: row.name,
    canonicalSmiles: row.canonical_smiles,
    morganFingerprint: row.morgan_fingerprint,
    fingerprintRadius: Number(row.fingerprint_radius),
    fingerprintBits: Number(row.fingerprint_bits),
    toolkit: row.toolkit,
    toolkitVersion: row.toolkit_version,
    encodingProfile: row.encoding_profile,
    evidenceId:row.source_evidence_id,evidenceBasis:row.evidence_basis,evidenceSummary:row.evidence_summary,evidenceProvenance:row.evidence_provenance,
    sourceRefs: [row.source_evidence_id, row.reaction_id].filter(Boolean),
    availableToSystemAt: iso(row.available_to_system_at),
    encodingCreatedAt: iso(row.encoding_created_at)
  }));
}
