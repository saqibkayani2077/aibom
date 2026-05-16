/**
 * AWS Bedrock adapter — v0.1 STUB.
 *
 * Will accept a Bedrock model id (e.g.
 * `anthropic.claude-3-5-sonnet-20241022-v2:0`) or an inference profile ARN.
 *
 * TODO(v0.2):
 *   - Use AWS SDK v3 (`@aws-sdk/client-bedrock`) to call `GetFoundationModel`
 *     / `GetInferenceProfile` and extract provider, modalities, customisations
 *   - For provisioned-throughput model ARNs, recurse into the base model
 *   - Capture dataResidency from the AWS region in the ARN
 */

import type { AdapterResult } from "./index.js";
import type { AibomModel } from "../core/schema.js";

export function fromBedrock(id: string): AdapterResult {
  const model: AibomModel = {
    id: `urn:aibom:model:bedrock:${id.replace(/[^a-z0-9-]/gi, "-")}`,
    name: id,
    providerId: id.split(".")[0] || "aws-bedrock",
    kind: "foundation-model",
    accessMode: "api",
    licence: "AWS Service Terms + provider EULA",
    hashSha256: null,
    hashIsBlackBox: true,
    trainingDataSummary:
      "TODO(v0.2): resolve via @aws-sdk/client-bedrock GetFoundationModel / GetInferenceProfile",
    dataResidency: "TODO: derive from inference-profile ARN region",
  };
  return { models: [model] };
}
