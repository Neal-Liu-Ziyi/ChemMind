export const PROJECT_RELATION_INPUT_TYPES = Object.freeze([
  "parent",
  "child",
  "follow-up",
  "parallel"
]);

export function normalizeProjectRelation(currentProjectId, relatedProjectId, relationshipType) {
  if (!currentProjectId || !relatedProjectId) throw new Error("Both projects are required");
  if (currentProjectId === relatedProjectId) throw new Error("A project cannot relate to itself");
  if (!PROJECT_RELATION_INPUT_TYPES.includes(relationshipType)) {
    throw new Error("Project relationship type is not supported");
  }

  if (relationshipType === "parent") {
    return {
      relationKind: "parent-child",
      leftProjectId: relatedProjectId,
      rightProjectId: currentProjectId
    };
  }
  if (relationshipType === "child") {
    return {
      relationKind: "parent-child",
      leftProjectId: currentProjectId,
      rightProjectId: relatedProjectId
    };
  }
  if (relationshipType === "follow-up") {
    return {
      relationKind: "follow-up",
      leftProjectId: relatedProjectId,
      rightProjectId: currentProjectId
    };
  }
  return {
    relationKind: "parallel",
    leftProjectId: [currentProjectId, relatedProjectId].sort()[0],
    rightProjectId: [currentProjectId, relatedProjectId].sort()[1]
  };
}

export function describeProjectRelation(relation, currentProjectId) {
  const currentIsLeft = relation.leftProjectId === currentProjectId;
  if (!currentIsLeft && relation.rightProjectId !== currentProjectId) {
    throw new Error("Project is not part of this relationship");
  }
  if (relation.relationKind === "parent-child") {
    return {
      relationshipType: currentIsLeft ? "child" : "parent",
      direction: currentIsLeft ? "parent-of" : "child-of"
    };
  }
  if (relation.relationKind === "follow-up") {
    return {
      relationshipType: "follow-up",
      direction: currentIsLeft ? "continued-by" : "follows"
    };
  }
  return { relationshipType: "parallel", direction: "parallel-with" };
}
