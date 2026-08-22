import assert from "node:assert/strict";
import test from "node:test";
import {
  describeProjectRelation,
  normalizeProjectRelation
} from "../src/project-connections.mjs";

test("parent and child inputs normalize into one directional edge", () => {
  assert.deepEqual(normalizeProjectRelation("PRJ-CURRENT", "PRJ-RELATED", "parent"), {
    relationKind: "parent-child",
    leftProjectId: "PRJ-RELATED",
    rightProjectId: "PRJ-CURRENT"
  });
  assert.deepEqual(normalizeProjectRelation("PRJ-CURRENT", "PRJ-RELATED", "child"), {
    relationKind: "parent-child",
    leftProjectId: "PRJ-CURRENT",
    rightProjectId: "PRJ-RELATED"
  });
});

test("follow-up keeps predecessor before the continuing project", () => {
  const relation = normalizeProjectRelation("PRJ-NEW", "PRJ-OLD", "follow-up");
  assert.equal(relation.leftProjectId, "PRJ-OLD");
  assert.equal(relation.rightProjectId, "PRJ-NEW");
  assert.deepEqual(describeProjectRelation(relation, "PRJ-NEW"), {
    relationshipType: "follow-up",
    direction: "follows"
  });
  assert.deepEqual(describeProjectRelation(relation, "PRJ-OLD"), {
    relationshipType: "follow-up",
    direction: "continued-by"
  });
});

test("parallel relations use stable project ordering and reject self links", () => {
  assert.deepEqual(normalizeProjectRelation("PRJ-Z", "PRJ-A", "parallel"), {
    relationKind: "parallel",
    leftProjectId: "PRJ-A",
    rightProjectId: "PRJ-Z"
  });
  assert.throws(
    () => normalizeProjectRelation("PRJ-1", "PRJ-1", "parallel"),
    /cannot relate to itself/
  );
});
