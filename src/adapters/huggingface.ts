/**
 * Hugging Face adapter.
 *
 * Accepts either:
 *  - `org/name`  e.g. `meta-llama/Llama-3.1-8B-Instruct`
 *  - a full URL  e.g. `https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct`
 *
 * v0.1 strategy: try to fetch the public HF API metadata. If the network call
 * fails (offline / private repo / 404), fall back to a metadata-light Model
 * entry built from the repo coordinates alone, so the generator never blocks
 * on network. This is the same approach `syft` takes for SBOM generation.
 *
 * A real-world deployment would also parse the README model card front matter
 * for `licence`, `language`, `tags`, etc.; that's deferred to v0.2.
 */

import type { AdapterResult } from "./index.js";
import type { AibomModel } from "../core/schema.js";

interface HfApiResponse {
  id?: string;
  modelId?: string;
  sha?: string;
  pipeline_tag?: string;
  tags?: string[];
  library_name?: string;
  license?: string;
  cardData?: { license?: string; language?: string | string[] };
}

function parseRepoId(input: string): { repoId: string; url: string } {
  let repoId = input.trim();
  if (repoId.startsWith("http://") || repoId.startsWith("https://")) {
    const url = new URL(repoId);
    // strip leading slash + trailing path segments
    repoId = url.pathname.replace(/^\/+/, "").split("/").slice(0, 2).join("/");
  }
  if (!repoId.includes("/")) {
    throw new Error(
      `Hugging Face repo id must be in 'org/name' form (got '${input}')`,
    );
  }
  const url = `https://huggingface.co/${repoId}`;
  return { repoId, url };
}

async function tryFetchMetadata(repoId: string): Promise<HfApiResponse | null> {
  try {
    const res = await fetch(`https://huggingface.co/api/models/${repoId}`, {
      headers: { Accept: "application/json" },
      // 5s timeout; keeps offline path snappy
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as HfApiResponse;
  } catch {
    // Offline, DNS failure, timeout — fall back to a metadata-light record.
    return null;
  }
}

function inferKind(meta: HfApiResponse | null): AibomModel["kind"] {
  const tags = new Set(meta?.tags ?? []);
  if (tags.has("lora") || tags.has("peft")) return "lora-adapter";
  if (tags.has("sentence-transformers") || meta?.pipeline_tag === "feature-extraction") {
    return "embedding-model";
  }
  if (meta?.pipeline_tag === "text-classification") return "classifier";
  // Default — most chat / completion / instruct models
  return "foundation-model";
}

export async function fromHuggingFace(id: string): Promise<AdapterResult> {
  const { repoId, url } = parseRepoId(id);
  const meta = await tryFetchMetadata(repoId);

  const licence = meta?.license ?? meta?.cardData?.license ?? "unknown";
  const sha = meta?.sha;

  const model: AibomModel = {
    id: `urn:aibom:model:huggingface:${repoId.replace(/\//g, ":")}`,
    name: meta?.id ?? meta?.modelId ?? repoId,
    providerId: `huggingface:${repoId.split("/")[0]}`,
    kind: inferKind(meta),
    accessMode: "self-hosted",
    licence,
    hashSha256: sha && /^[a-f0-9]{40,64}$/i.test(sha) && sha.length === 64 ? sha : null,
    hashIsBlackBox: sha ? false : true,
    trainingDataSummary: `See model card at ${url}`,
  };

  return { models: [model] };
}
