export const OPPORTUNITY_TRANSITIONS = Object.freeze({
  draft: Object.freeze(["under-review", "closed"]),
  "under-review": Object.freeze(["prioritized", "closed"]),
  prioritized: Object.freeze(["closed"]),
  "promoted-to-project": Object.freeze([]),
  closed: Object.freeze([])
});

export function assertOpportunityTransition(currentStatus, nextStatus) {
  if (!OPPORTUNITY_TRANSITIONS[currentStatus]?.includes(nextStatus)) {
    throw new Error(`Opportunity cannot move from ${currentStatus} to ${nextStatus}`);
  }
}

export function buildOpportunityOriginSnapshot({
  opportunity,
  project,
  evidenceLinks,
  promotedAt
}) {
  return {
    schemaVersion: "1.0",
    promotedAt: new Date(promotedAt).toISOString(),
    opportunity: {
      id: opportunity.id,
      title: opportunity.title,
      researchQuestion: opportunity.researchQuestion,
      rationale: opportunity.rationale,
      sourceClaimId: opportunity.sourceClaimId,
      sourceClaimTitle: opportunity.sourceClaimTitle,
      sourceClaimStatement: opportunity.sourceClaimStatement
    },
    evidenceLinks: evidenceLinks.map((link) => ({
      evidenceId: link.evidenceId,
      evidenceTitle: link.evidenceTitle,
      evidenceProjectId: link.evidenceProjectId,
      relationship: link.relationship,
      rationale: link.rationale
    })),
    projectBoundary: {
      name: project.name,
      objective: project.objective,
      constraints: [...project.constraints],
      successCriteria: [...project.successCriteria],
      budgetNotes: project.budgetNotes,
      safetyConstraints: [...project.safetyConstraints],
      stopConditions: [...project.stopConditions]
    }
  };
}
