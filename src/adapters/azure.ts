/**
 * Azure AI Foundry adapter — v0.1 STUB.
 *
 * Will accept an Azure AI Foundry deployment id, in the form
 * `<resource-group>/<workspace>/<deployment-name>` or a full
 * `Microsoft.MachineLearningServices/workspaces/onlineEndpoints/deployments`
 * resource id.
 *
 * TODO(v0.2):
 *   - Use `@azure/arm-machinelearning` to fetch the deployment + model asset
 *   - Inline the registered Model asset's metadata (registry, version, tags)
 *   - Pull data residency from the workspace region
 *   - For PromptFlow deployments, walk the flow definition to enumerate
 *     dependent models / connections
 */

import type { AdapterResult } from "./index.js";
import type { AibomModel } from "../core/schema.js";

export function fromAzure(id: string): AdapterResult {
  const model: AibomModel = {
    id: `urn:aibom:model:azure:${id.replace(/[^a-z0-9-]/gi, "-")}`,
    name: id,
    providerId: "azure-ai-foundry",
    kind: "foundation-model",
    accessMode: "api",
    licence: "Azure Online Services Terms + provider EULA",
    hashSha256: null,
    hashIsBlackBox: true,
    trainingDataSummary:
      "TODO(v0.2): resolve via @azure/arm-machinelearning getDeployment + getModel",
    dataResidency: "TODO: derive from Azure workspace region",
  };
  return { models: [model] };
}
