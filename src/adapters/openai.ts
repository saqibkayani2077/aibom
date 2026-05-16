/**
 * OpenAI adapter — v0.1 STUB.
 *
 * Once implemented, this will accept an OpenAI fine-tune job id (e.g.
 * `ftjob-abc123`) or a deployed model id (`ft:gpt-4o-mini:my-org::abc`)
 * and call the OpenAI `/fine_tuning/jobs/{id}` + `/models/{id}` endpoints
 * to populate the Model + Dataset entries.
 *
 * TODO(v0.2):
 *   - Require OPENAI_API_KEY in env
 *   - Distinguish base-model vs fine-tune ids
 *   - Pull `training_file` metadata → Dataset entry
 *   - Pull `validation_file` metadata → Dataset entry with purpose='evaluation'
 *   - Map `hyperparameters` into trainingDataSummary
 */

import type { AdapterResult } from "./index.js";
import type { AibomModel } from "../core/schema.js";

export function fromOpenAi(id: string): AdapterResult {
  const model: AibomModel = {
    id: `urn:aibom:model:openai:${id.replace(/[^a-z0-9-]/gi, "-")}`,
    name: id,
    providerId: "openai",
    kind: id.startsWith("ft:") || id.startsWith("ftjob-") ? "fine-tune" : "foundation-model",
    accessMode: "api",
    licence: "OpenAI Usage Policies",
    hashSha256: null,
    hashIsBlackBox: true,
    trainingDataSummary:
      "TODO(v0.2): fetch /fine_tuning/jobs/{id} via OpenAI API and inline training_file metadata",
  };
  return { models: [model] };
}
