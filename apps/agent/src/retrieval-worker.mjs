import { validateLiteratureRetrievalInput } from "@auto-r/contracts/agent";

export function createLiteratureRetrievalTask({ runId, query, maxResults = 8 }) {
  const input = validateLiteratureRetrievalInput({ query, maxResults });
  return {
    runId,
    workerRole: "retrieval-worker",
    objective: "Search the approved Program literature and return exact Source Spans for researcher review.",
    inputRefs: [],
    allowedTools: ["search-literature-v1", "get-source-span-v1", "discover-online-literature-v2", "discover-online-literature-v3", "discover-online-literature-v4"],
    allowedSkills: ["literature-retrieval-skill-v1", "online-literature-discovery-skill-v2", "online-literature-discovery-skill-v3", "online-literature-discovery-skill-v4"],
    allowedSources: ["program-library", "evaluated-online-metadata"],
    outputSchema: "retrieval-return-v1",
    sideEffectLevel: "draft-only",
    query: input.query,
    maxResults: input.maxResults,
    budget: {
      maxToolCalls: 1 + Math.min(3, input.maxResults),
      maxTokens: 3000,
      maxDurationSeconds: 180
    }
  };
}
