import crypto from "node:crypto";

export const MODELING_DATASET_SCHEMA_VERSION = "auto-r-modeling-dataset-v1";
export const MODELING_FEATURE_PROFILE = "auto-r-reaction-features-v1";
export const MODELING_SPLIT_STRATEGY = "temporal-grouped";

const exclusionMessages = Object.freeze({
  REACTION_AFTER_CUTOFF: "The Reaction was not available to the system at the information cutoff.",
  SUPERSEDED_AT_CUTOFF: "A later Reaction revision was already available at the information cutoff.",
  SOURCE_EVIDENCE_AFTER_CUTOFF: "The source Evidence was not available at the information cutoff.",
  SOURCE_EVIDENCE_MISSING: "The source Evidence record is unavailable.",
  SOURCE_EVIDENCE_UNAVAILABLE: "The original source is unavailable or has been superseded. Review its current version before modeling.",
  SOURCE_EVIDENCE_NOT_MEASURED: "Inferred or unknown evidence cannot supply a measured training target.",
  ENCODING_MISSING_AT_CUTOFF: "No Reaction encoding was available at the information cutoff.",
  ENCODING_INVALID: "The Reaction encoding is invalid.",
  COMPONENT_ENCODING_MISSING: "At least one supplied component lacks an encoding at the information cutoff.",
  COMPONENT_ENCODING_INVALID: "At least one supplied component has an invalid encoding.",
  YIELD_TARGET_MISSING: "Yield is required for a yield-percent target.",
  OUTCOME_TARGET_MISSING: "A known experimental outcome is required for an outcome target."
});

function instant(value) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) throw new Error("Modeling dataset dates must be valid instants");
  return time;
}

function latestAtOrBefore(records, cutoffTime) {
  return records
    .filter((record) => instant(record.createdAt) <= cutoffTime)
    .sort((left, right) => instant(right.createdAt) - instant(left.createdAt))[0] || null;
}

function exclusion(code) {
  return { code, message: exclusionMessages[code] };
}

function stableGroupKey(canonicalReactionSmiles) {
  return `CRG-${crypto.createHash("sha256").update(canonicalReactionSmiles).digest("hex").slice(0, 20)}`;
}

function targetFor(reaction, target) {
  if (target === "yield-percent") {
    return reaction.yieldPercent == null
      ? { value: null, reason: exclusion("YIELD_TARGET_MISSING") }
      : { value: Number(reaction.yieldPercent), reason: null };
  }
  return !reaction.outcome || reaction.outcome === "unknown"
    ? { value: null, reason: exclusion("OUTCOME_TARGET_MISSING") }
    : { value: reaction.outcome, reason: null };
}

function modelFeatures(reaction, components, encodingsByComponent) {
  return {
    canonicalReactionSmiles: reaction.encoding.canonicalReactionSmiles,
    conditions: {
      temperatureC: reaction.temperatureC,
      durationHours: reaction.durationHours
    },
    components: components.map((component) => {
      const encoding = encodingsByComponent.get(component.id) || null;
      return {
        componentId: component.id,
        role: component.role,
        name: component.name,
        amountValue: component.amountValue,
        amountUnit: component.amountUnit,
        equivalents: component.equivalents,
        rawSmiles: component.smiles,
        canonicalSmiles: encoding?.canonicalSmiles || "",
        descriptors: encoding?.descriptors || {},
        morganFingerprint: encoding?.morganFingerprint || ""
      };
    })
  };
}

function assignPartitions(rows, testFraction) {
  const included = rows.filter((row) => row.eligibilityStatus === "included");
  const groups = new Map();
  for (const row of included) {
    const group = groups.get(row.groupKey) || { key: row.groupKey, rows: [], firstAvailableAt: row.reactionAvailableAt };
    group.rows.push(row);
    if (instant(row.reactionAvailableAt) < instant(group.firstAvailableAt)) {
      group.firstAvailableAt = row.reactionAvailableAt;
    }
    groups.set(row.groupKey, group);
  }

  const orderedGroups = [...groups.values()].sort((left, right) => {
    const difference = instant(left.firstAvailableAt) - instant(right.firstAvailableAt);
    return difference || left.key.localeCompare(right.key);
  });
  const testGroupCount = orderedGroups.length < 2
    ? 0
    : Math.min(
      orderedGroups.length - 1,
      Math.max(1, Math.round(orderedGroups.length * testFraction))
    );
  const testGroups = new Set(
    testGroupCount
      ? orderedGroups.slice(-testGroupCount).map((group) => group.key)
      : []
  );
  for (const row of included) {
    row.partition = testGroups.has(row.groupKey) ? "test" : "train";
  }

  return {
    groupCount: orderedGroups.length,
    trainCount: included.filter((row) => row.partition === "train").length,
    testCount: included.filter((row) => row.partition === "test").length
  };
}

export function buildModelingDatasetPreview(source, configuration) {
  const cutoffTime = instant(configuration.informationCutoff);
  const evidenceById = new Map(source.evidence.map((item) => [item.id, item]));
  const componentsByReaction = new Map();
  for (const component of source.components) {
    const components = componentsByReaction.get(component.reactionId) || [];
    components.push(component);
    componentsByReaction.set(component.reactionId, components);
  }
  for (const components of componentsByReaction.values()) {
    components.sort((left, right) => left.position - right.position);
  }

  const reactionEncodings = new Map();
  for (const encoding of source.reactionEncodings) {
    const encodings = reactionEncodings.get(encoding.reactionId) || [];
    encodings.push(encoding);
    reactionEncodings.set(encoding.reactionId, encodings);
  }
  const componentEncodings = new Map();
  for (const encoding of source.componentEncodings) {
    const encodings = componentEncodings.get(encoding.componentId) || [];
    encodings.push(encoding);
    componentEncodings.set(encoding.componentId, encodings);
  }

  const supersedingAvailability = new Map();
  for (const reaction of source.reactions) {
    if (reaction.supersedesReactionId) {
      supersedingAvailability.set(reaction.supersedesReactionId, reaction.availableToSystemAt);
    }
  }

  const rows = source.reactions.map((reaction) => {
    const reasons = [];
    const reactionAvailable = instant(reaction.availableToSystemAt) <= cutoffTime;
    if (!reactionAvailable) reasons.push(exclusion("REACTION_AFTER_CUTOFF"));
    const supersededAt = supersedingAvailability.get(reaction.id);
    if (supersededAt && instant(supersededAt) <= cutoffTime) {
      reasons.push(exclusion("SUPERSEDED_AT_CUTOFF"));
    }

    const evidence = evidenceById.get(reaction.sourceEvidenceId) || null;
    if (!evidence) {
      reasons.push(exclusion("SOURCE_EVIDENCE_MISSING"));
    } else if (instant(evidence.availableToSystemAt) > cutoffTime) {
      reasons.push(exclusion("SOURCE_EVIDENCE_AFTER_CUTOFF"));
    }
    if(evidence?.sourceAvailable===false) reasons.push(exclusion("SOURCE_EVIDENCE_UNAVAILABLE"));
    if(['inferred','unknown'].includes(evidence?.evidenceBasis)) reasons.push(exclusion("SOURCE_EVIDENCE_NOT_MEASURED"));

    const encoding = latestAtOrBefore(reactionEncodings.get(reaction.id) || [], cutoffTime);
    if (!encoding) {
      reasons.push(exclusion("ENCODING_MISSING_AT_CUTOFF"));
    } else if (encoding.status !== "validated") {
      reasons.push(exclusion("ENCODING_INVALID"));
    }

    const components = componentsByReaction.get(reaction.id) || [];
    const encodingsByComponent = new Map();
    for (const component of components.filter((item) => item.smiles)) {
      const componentEncoding = latestAtOrBefore(
        componentEncodings.get(component.id) || [],
        cutoffTime
      );
      if (!componentEncoding) {
        reasons.push(exclusion("COMPONENT_ENCODING_MISSING"));
      } else {
        encodingsByComponent.set(component.id, componentEncoding);
        if (componentEncoding.status !== "validated") {
          reasons.push(exclusion("COMPONENT_ENCODING_INVALID"));
        }
      }
    }

    const target = targetFor(reaction, configuration.target);
    if (target.reason) reasons.push(target.reason);
    const uniqueReasons = [...new Map(reasons.map((reason) => [reason.code, reason])).values()];
    const eligible = uniqueReasons.length === 0;
    const canonicalReactionSmiles = eligible ? encoding.canonicalReactionSmiles : "";
    const groupKey = eligible ? stableGroupKey(canonicalReactionSmiles) : "";
    const reactionWithEncoding = { ...reaction, encoding };

    return {
      sourceReactionId: reaction.id,
      reactionRevisionNumber: reaction.revisionNumber,
      supersedesReactionId: reaction.supersedesReactionId || null,
      reactionTitle: reaction.title,
      sourceEvidenceId: reaction.sourceEvidenceId,
      sourceEvidenceTitle: evidence?.title || "",
      reactionObservedAt: reaction.observedAt,
      reactionAvailableAt: reaction.availableToSystemAt,
      reactionEncodingId: encoding?.id || null,
      encodingCreatedAt: encoding?.createdAt || null,
      eligibilityStatus: eligible ? "included" : "excluded",
      exclusionReasons: uniqueReasons,
      partition: eligible ? "train" : "excluded",
      groupKey,
      targetValue: eligible ? target.value : null,
      features: eligible ? modelFeatures(reactionWithEncoding, components, encodingsByComponent) : {},
      provenance: {
        sourceReactionId: reaction.id,
        reactionRevisionNumber: reaction.revisionNumber,
        supersedesReactionId: reaction.supersedesReactionId || null,
        sourceEvidenceId: reaction.sourceEvidenceId,
        sourceFingerprint: evidence?.sourceFingerprint || null,
        reactionObservedAt: reaction.observedAt,
        reactionAvailableAt: reaction.availableToSystemAt,
        reactionEncodingId: encoding?.id || null,
        encodingCreatedAt: encoding?.createdAt || null,
        encodingToolkit: encoding?.toolkit || "",
        encodingToolkitVersion: encoding?.toolkitVersion || "",
        encodingProfile: encoding?.encodingProfile || "",
        informationCutoff: configuration.informationCutoff
      }
    };
  }).sort((left, right) => {
    const difference = instant(left.reactionAvailableAt) - instant(right.reactionAvailableAt);
    return difference || left.sourceReactionId.localeCompare(right.sourceReactionId);
  });

  const partitionMetrics = assignPartitions(rows, configuration.testFraction);
  const includedCount = rows.filter((row) => row.eligibilityStatus === "included").length;
  const excludedCount = rows.length - includedCount;
  const preview = {
    schemaVersion: MODELING_DATASET_SCHEMA_VERSION,
    featureProfile: MODELING_FEATURE_PROFILE,
    target: configuration.target,
    informationCutoff: configuration.informationCutoff,
    splitStrategy: MODELING_SPLIT_STRATEGY,
    testFraction: configuration.testFraction,
    status: partitionMetrics.trainCount > 0 && partitionMetrics.testCount > 0
      ? "ready"
      : "insufficient-split",
    metrics: {
      totalCount: rows.length,
      includedCount,
      excludedCount,
      ...partitionMetrics,
      splitReady: partitionMetrics.trainCount > 0 && partitionMetrics.testCount > 0
    },
    rows
  };
  return {...preview,previewHash:crypto.createHash('sha256').update(JSON.stringify(preview)).digest('hex')};
}
