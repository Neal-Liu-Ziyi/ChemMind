import { listContextContracts } from "@auto-r/agent";
import { getContextContractEvaluationStatus } from "../repositories/agent-context-repository.mjs";

export async function getAgentContextContractRuntime() {
  const contracts = listContextContracts();
  const status = await getContextContractEvaluationStatus();
  return { registryVersion: contracts[0]?.registryVersion || "context-contract-registry-v1", evaluatorVersion: "context-contract-evaluator-v1", contracts: contracts.map(({ requiredInvariants, allowedMemoryScopes, allowedSourceTypes, requiredLayerOrder, rawSourceTextPolicy, ...contract }) => ({ ...contract, invariantCount: requiredInvariants.length, allowedMemoryScopeCount: allowedMemoryScopes.length, allowedSourceTypeCount: allowedSourceTypes.length, layerCount: requiredLayerOrder.length, rawSourceTextPolicy })), ...status, ready: contracts.length === 4 && status.failedCount === 0 };
}
