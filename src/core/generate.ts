/**
 * Build an AI-BOM document from adapter output.
 *
 * The adapter does the source-specific extraction (HF, LoRA, etc.) and returns
 * a partial document. `generateAibom` is responsible for:
 *  - injecting the JSON-LD context + spec version + document id + timestamps
 *  - filling in sensible defaults for system / policies so the document is
 *    structurally valid even when the adapter cannot infer them (the adapter
 *    sets `system.id` / `system.name` to placeholders that the user MUST
 *    edit before sharing the AI-BOM externally)
 *
 * For v0.1 the default System block and required Policies are marked as
 * placeholders so `verify` passes but `inspect` makes the gaps obvious.
 */

import { randomUUID } from "node:crypto";
import { dispatchAdapter } from "../adapters/index.js";
import { AIBOM_CONTEXT_URL, AIBOM_SPEC_VERSION, AIBOM_TOOL_ID } from "../types.js";
import type {
  AibomDocument,
  AibomPolicy,
  AibomSystem,
} from "./schema.js";

export interface GenerateOptions {
  /** Adapter spec in the form `<adapter>:<id>`, e.g. `huggingface:org/name`. */
  source: string;
  /** Optional system block to override the placeholder. */
  system?: AibomSystem;
  /** Optional policies array to override the placeholder set. */
  policies?: AibomPolicy[];
  /** Override the document creator (useful for CI-generated documents). */
  createdBy?: { name: string; tool: string };
}

function placeholderSystem(): AibomSystem {
  return {
    id: "urn:aibom:system:UNCONFIGURED",
    name: "UNCONFIGURED — replace before publishing",
    version: "0.0.0",
    purpose: "TODO: describe the deployed AI system's purpose",
    riskClassification: "TODO: classify under EU AI Act Annex III / equivalent",
  };
}

function placeholderPolicies(): AibomPolicy[] {
  return [
    {
      id: "urn:aibom:policy:usage-placeholder",
      kind: "usage",
      owner: "TODO@example.com",
    },
    {
      id: "urn:aibom:policy:human-oversight-placeholder",
      kind: "human-oversight",
      owner: "TODO@example.com",
    },
    {
      id: "urn:aibom:policy:incident-response-placeholder",
      kind: "incident-response",
      owner: "TODO@example.com",
    },
  ];
}

export async function generateAibom(options: GenerateOptions): Promise<AibomDocument> {
  const adapterOutput = await dispatchAdapter(options.source);

  const doc: AibomDocument = {
    "@context": AIBOM_CONTEXT_URL,
    specVersion: AIBOM_SPEC_VERSION,
    documentId: `urn:uuid:${randomUUID()}`,
    createdAt: new Date().toISOString(),
    createdBy: options.createdBy ?? {
      name: process.env["USER"] ?? process.env["USERNAME"] ?? "unknown",
      tool: AIBOM_TOOL_ID,
    },
    system: options.system ?? placeholderSystem(),
    models: adapterOutput.models,
    datasets: adapterOutput.datasets ?? [],
    evaluations: adapterOutput.evaluations ?? [],
    dependencies: adapterOutput.dependencies ?? [],
    policies: options.policies ?? placeholderPolicies(),
    signatures: [],
  };

  return doc;
}
