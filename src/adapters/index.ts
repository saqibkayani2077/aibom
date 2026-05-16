/**
 * Adapter registry and dispatcher.
 *
 * Adapter spec format: `<name>:<id>` — e.g. `huggingface:meta-llama/Llama-3.1-8B-Instruct`.
 * Each adapter receives the part after the first colon as its `id`.
 *
 * An adapter returns a partial AI-BOM with at least one model. The generator
 * is responsible for the document header / system / policies.
 */

import type {
  AibomDataset,
  AibomDependency,
  AibomEvaluation,
  AibomModel,
} from "../core/schema.js";
import { fromHuggingFace } from "./huggingface.js";
import { fromLora } from "./lora.js";
import { fromOpenAi } from "./openai.js";
import { fromBedrock } from "./bedrock.js";
import { fromAzure } from "./azure.js";

export interface AdapterResult {
  models: AibomModel[];
  datasets?: AibomDataset[];
  evaluations?: AibomEvaluation[];
  dependencies?: AibomDependency[];
}

export type AdapterFn = (id: string) => Promise<AdapterResult> | AdapterResult;

const REGISTRY: Record<string, AdapterFn> = {
  huggingface: fromHuggingFace,
  hf: fromHuggingFace, // alias
  lora: fromLora,
  openai: fromOpenAi,
  bedrock: fromBedrock,
  azure: fromAzure,
};

export function listAdapters(): string[] {
  return Object.keys(REGISTRY).sort();
}

export async function dispatchAdapter(source: string): Promise<AdapterResult> {
  const idx = source.indexOf(":");
  if (idx <= 0) {
    throw new Error(
      `Invalid --source value '${source}'. Expected '<adapter>:<id>', e.g. 'huggingface:meta-llama/Llama-3.1-8B-Instruct'. Available adapters: ${listAdapters().join(", ")}`,
    );
  }
  const adapterName = source.slice(0, idx).toLowerCase();
  const id = source.slice(idx + 1);

  const adapter = REGISTRY[adapterName];
  if (!adapter) {
    throw new Error(
      `Unknown adapter '${adapterName}'. Available: ${listAdapters().join(", ")}`,
    );
  }
  return adapter(id);
}
