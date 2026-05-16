/**
 * Tests for `generateAibom` and the adapters.
 *
 * The Hugging Face adapter is allowed to hit the real API in a real CI run
 * but the test below stubs `fetch` so the test suite is offline-safe.
 * The LoRA adapter test writes a temp directory with a real adapter_config.json.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { generateAibom } from "../src/core/generate.js";
import { fromHuggingFace } from "../src/adapters/huggingface.js";
import { fromLora } from "../src/adapters/lora.js";
import { fromOpenAi } from "../src/adapters/openai.js";
import { fromBedrock } from "../src/adapters/bedrock.js";
import { fromAzure } from "../src/adapters/azure.js";
import { dispatchAdapter } from "../src/adapters/index.js";
import { verifyAibom } from "../src/core/verify.js";
import { AIBOM_CONTEXT_URL } from "../src/types.js";

const HF_FIXTURE_PATH = resolve(__dirname, "fixtures/example-huggingface-model.json");

describe("Hugging Face adapter", () => {
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    originalFetch = globalThis.fetch;
    const fixture = JSON.parse(await readFile(HF_FIXTURE_PATH, "utf8"));
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify(fixture), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("builds a Model entry from an org/name repo id", async () => {
    const result = await fromHuggingFace("meta-llama/Llama-3.1-8B-Instruct");
    expect(result.models).toHaveLength(1);
    const m = result.models[0]!;
    expect(m.kind).toBe("foundation-model");
    expect(m.providerId).toBe("huggingface:meta-llama");
    expect(m.licence).toBe("llama3.1");
    expect(m.accessMode).toBe("self-hosted");
    expect(m.id).toMatch(/^urn:aibom:model:huggingface:/);
  });

  it("accepts a full Hugging Face URL", async () => {
    const result = await fromHuggingFace(
      "https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct",
    );
    expect(result.models[0]!.name).toBe("meta-llama/Llama-3.1-8B-Instruct");
  });

  it("falls back gracefully when the HF API is unreachable", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("ENOTFOUND");
    }) as unknown as typeof fetch;
    const result = await fromHuggingFace("some-org/some-model");
    expect(result.models[0]!.licence).toBe("unknown");
    expect(result.models[0]!.hashIsBlackBox).toBe(true);
  });
});

describe("LoRA adapter", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aibom-lora-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("produces lora-adapter + base-model entries from adapter_config.json", async () => {
    await writeFile(
      join(dir, "adapter_config.json"),
      JSON.stringify({
        peft_type: "LORA",
        task_type: "CAUSAL_LM",
        r: 16,
        lora_alpha: 32,
        target_modules: ["q_proj", "v_proj"],
        base_model_name_or_path: "meta-llama/Llama-3.1-8B-Instruct",
      }),
    );

    const result = await fromLora(dir);
    expect(result.models).toHaveLength(2);
    const adapter = result.models.find((m) => m.kind === "lora-adapter");
    const base = result.models.find((m) => m.kind === "foundation-model");
    expect(adapter).toBeDefined();
    expect(base).toBeDefined();
    expect(adapter!.trainingDataSummary).toContain("rank r=16");
    expect(base!.name).toBe("meta-llama/Llama-3.1-8B-Instruct");
  });

  it("hashes adapter_model.bin when present", async () => {
    await writeFile(
      join(dir, "adapter_config.json"),
      JSON.stringify({ peft_type: "LORA" }),
    );
    await writeFile(join(dir, "adapter_model.bin"), Buffer.from("fake-weights"));
    const result = await fromLora(dir);
    expect(result.models[0]!.hashSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.models[0]!.hashIsBlackBox).toBe(false);
  });

  it("throws when adapter_config.json is missing", async () => {
    await expect(fromLora(dir)).rejects.toThrow(/adapter_config.json/);
  });
});

describe("Stub adapters", () => {
  it("openai stub emits a model with a TODO note", () => {
    const result = fromOpenAi("ftjob-abc123");
    expect(result.models[0]!.providerId).toBe("openai");
    expect(result.models[0]!.kind).toBe("fine-tune");
    expect(result.models[0]!.trainingDataSummary).toContain("TODO");
  });

  it("bedrock stub emits an api-mode model", () => {
    const result = fromBedrock("anthropic.claude-3-5-sonnet-20241022-v2:0");
    expect(result.models[0]!.accessMode).toBe("api");
    expect(result.models[0]!.providerId).toBe("anthropic");
  });

  it("azure stub emits an api-mode model", () => {
    const result = fromAzure("rg/ws/my-deployment");
    expect(result.models[0]!.accessMode).toBe("api");
    expect(result.models[0]!.providerId).toBe("azure-ai-foundry");
  });
});

describe("dispatchAdapter", () => {
  it("rejects an unknown adapter name", async () => {
    await expect(dispatchAdapter("nope:foo")).rejects.toThrow(/Unknown adapter/);
  });

  it("rejects a malformed source string", async () => {
    await expect(dispatchAdapter("no-colon-here")).rejects.toThrow(/Invalid --source/);
  });

  it("dispatches to the openai stub by name", async () => {
    const result = await dispatchAdapter("openai:gpt-4o-mini");
    expect(result.models[0]!.providerId).toBe("openai");
  });
});

describe("generateAibom", () => {
  it("produces a verifiable document end-to-end (using openai stub)", async () => {
    const doc = await generateAibom({ source: "openai:gpt-4o-mini" });
    expect(doc["@context"]).toBe(AIBOM_CONTEXT_URL);
    expect(doc.specVersion).toBe("0.1");
    expect(doc.documentId).toMatch(/^urn:uuid:/);
    expect(doc.models).toHaveLength(1);
    // Default placeholder system + policies should at least pass schema.
    const verified = verifyAibom(doc);
    expect(verified.valid).toBe(true);
  });
});
