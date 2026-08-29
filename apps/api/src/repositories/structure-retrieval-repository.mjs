import { query } from "./database.mjs";

const iso = (value) => value == null ? null : new Date(value).toISOString();

export async function listProjectStructureCandidates({ projectId, informationCutoff, limit = 1000 }) {
  const boundedLimit = Math.min(5000, Math.max(1, Number(limit) || 1000));
  const result = await query(
    `SELECT DISTINCT ON (component.id)
      encoding.id AS encoding_id, encoding.canonical_smiles, encoding.morgan_fingerprint,
      encoding.fingerprint_radius, encoding.fingerprint_bits, encoding.toolkit,
      encoding.toolkit_version, encoding.encoding_profile, encoding.created_at AS encoding_created_at,
      component.id AS component_id, component.role, component.name,
      reaction.id AS reaction_id, reaction.title AS reaction_title,
      reaction.available_to_system_at, reaction.source_evidence_id
     FROM reaction_components component
     JOIN reaction_records reaction
       ON reaction.id = component.reaction_id AND reaction.project_id = component.project_id
     JOIN component_structure_encodings encoding
       ON encoding.component_id = component.id AND encoding.project_id = component.project_id
     WHERE component.project_id = $1
       AND encoding.status = 'validated'
       AND reaction.available_to_system_at <= $2
       AND NOT EXISTS (
         SELECT 1 FROM reaction_records successor
         WHERE successor.supersedes_reaction_id = reaction.id
           AND successor.available_to_system_at <= $2
       )
     ORDER BY component.id, encoding.created_at DESC, encoding.id DESC
     LIMIT $3`,
    [projectId, informationCutoff, boundedLimit]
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
    sourceRefs: [row.source_evidence_id, row.reaction_id].filter(Boolean),
    availableToSystemAt: iso(row.available_to_system_at),
    encodingCreatedAt: iso(row.encoding_created_at)
  }));
}
