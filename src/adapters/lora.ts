/**
 * LoRA / PEFT local-adapter adapter.
 *
 * Reads a directory containing PEFT's `adapter_config.json` (the format
 * Hugging Face's `peft` library writes) and produces a `lora-adapter` Model
 * entry. If the adapter has a `base_model_name_or_path`, we also emit a
 * stub Model entry for the base model with `accessMode: "api"` and a
 * black-box hash so the resulting AI-BOM captures the full lineage.
 *
 * If `adapter_model.safetensors` (or `.bin`) is present, its SHA-256 is
 * included as the lora-adapter Model's `hashSha256`.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import type { AdapterResult } from "./index.js";
import type { AibomModel } from "../core/schema.js";

interface AdapterConfig {
  base_model_name_or_path?: string;
  peft_type?: string;
  task_type?: string;
  r?: number;
  lora_alpha?: number;
  target_modules?: string[];
}

const ADAPTER_FILE_CANDIDATES = [
  "adapter_model.safetensors",
  "adapter_model.bin",
];

async function hashFile(path: string): Promise<string> {
  const buf = await readFile(path);
  return createHash("sha256").update(buf).digest("hex");
}

export async function fromLora(id: string): Promise<AdapterResult> {
  const dir = resolve(id);
  const configPath = join(dir, "adapter_config.json");
  if (!existsSync(configPath) || !statSync(configPath).isFile()) {
    throw new Error(
      `lora adapter: expected 'adapter_config.json' inside '${dir}' (PEFT format)`,
    );
  }

  const config = JSON.parse(await readFile(configPath, "utf8")) as AdapterConfig;

  let adapterHash: string | null = null;
  for (const candidate of ADAPTER_FILE_CANDIDATES) {
    const p = join(dir, candidate);
    if (existsSync(p) && statSync(p).isFile()) {
      adapterHash = await hashFile(p);
      break;
    }
  }

  const adapterName = basename(dir);
  const adapterUrn = `urn:aibom:model:lora:${adapterName.replace(/[^a-z0-9-]/gi, "-")}`;

  const trainingSummary = [
    config.peft_type ? `PEFT type: ${config.peft_type}` : null,
    config.task_type ? `task: ${config.task_type}` : null,
    typeof config.r === "number" ? `rank r=${config.r}` : null,
    typeof config.lora_alpha === "number" ? `alpha=${config.lora_alpha}` : null,
    config.target_modules
      ? `target modules: ${config.target_modules.join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join("; ");

  const adapterModel: AibomModel = {
    id: adapterUrn,
    name: adapterName,
    providerId: "local",
    kind: "lora-adapter",
    accessMode: "self-hosted",
    licence: "unknown",
    hashSha256: adapterHash,
    hashIsBlackBox: adapterHash ? false : true,
    trainingDataSummary:
      trainingSummary || "LoRA adapter — see local adapter_config.json",
  };

  const models: AibomModel[] = [adapterModel];

  if (config.base_model_name_or_path) {
    const base = config.base_model_name_or_path;
    const safeBase = base.replace(/[^a-z0-9:./-]/gi, "-").replace(/\//g, ":");
    const baseProvider = base.includes("/") ? base.split("/")[0]! : "unknown";
    models.push({
      id: `urn:aibom:model:base:${safeBase}`,
      name: base,
      providerId: baseProvider,
      kind: "foundation-model",
      accessMode: "api",
      licence: "see base model card",
      hashSha256: null,
      hashIsBlackBox: true,
      trainingDataSummary: `Base model for ${adapterName}; see provider model card`,
    });
  }

  return { models };
}
