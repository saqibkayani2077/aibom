/**
 * Schema-level tests — exercise the Zod schema directly without going
 * through the CLI. Covers the happy path plus a representative selection
 * of failure modes that are easy to trip in real-world usage.
 */

import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  AibomDocumentSchema,
  AibomModelSchema,
} from "../src/core/schema.js";

const FIXTURE = resolve(__dirname, "fixtures/example-aibom.jsonld");

async function loadFixture(): Promise<unknown> {
  const raw = await readFile(FIXTURE, "utf8");
  return JSON.parse(raw);
}

describe("AibomDocumentSchema", () => {
  it("accepts the example AI-BOM fixture", async () => {
    const doc = await loadFixture();
    const result = AibomDocumentSchema.safeParse(doc);
    if (!result.success) {
      // Surface the issues if this ever fails — much faster to debug.
      console.error(result.error.issues);
    }
    expect(result.success).toBe(true);
  });

  it("rejects a document with no models", async () => {
    const doc = (await loadFixture()) as { models: unknown[] };
    doc.models = [];
    const result = AibomDocumentSchema.safeParse(doc);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" | ");
      expect(messages).toContain("At least one model is required");
    }
  });

  it("rejects a document missing required policies (human-oversight)", async () => {
    const doc = (await loadFixture()) as {
      policies: Array<{ kind: string }>;
    };
    doc.policies = doc.policies.filter((p) => p.kind !== "human-oversight");
    const result = AibomDocumentSchema.safeParse(doc);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" | ");
      expect(messages).toContain("'human-oversight'");
    }
  });

  it("rejects a fine-tune model with no datasets", async () => {
    const doc = (await loadFixture()) as { datasets: unknown[] };
    doc.datasets = [];
    const result = AibomDocumentSchema.safeParse(doc);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" | ");
      expect(messages).toContain("dataset is required");
    }
  });

  it("rejects evaluations that reference an unknown modelId", async () => {
    const doc = (await loadFixture()) as {
      evaluations: Array<{ modelId: string }>;
    };
    doc.evaluations[0]!.modelId = "urn:aibom:model:does-not-exist";
    const result = AibomDocumentSchema.safeParse(doc);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" | ");
      expect(messages).toContain("unknown modelId");
    }
  });

  it("rejects a documentId that is not a urn:uuid", async () => {
    const doc = (await loadFixture()) as { documentId: string };
    doc.documentId = "not-a-urn";
    const result = AibomDocumentSchema.safeParse(doc);
    expect(result.success).toBe(false);
  });
});

describe("AibomModelSchema", () => {
  it("requires hashSha256 (or explicit hashIsBlackBox) for self-hosted models", () => {
    const result = AibomModelSchema.safeParse({
      id: "urn:aibom:model:test",
      name: "test",
      providerId: "test",
      kind: "foundation-model",
      accessMode: "self-hosted",
      licence: "MIT",
      // no hashSha256, no hashIsBlackBox
    });
    expect(result.success).toBe(false);
  });

  it("accepts a self-hosted model that explicitly opts out via hashIsBlackBox", () => {
    const result = AibomModelSchema.safeParse({
      id: "urn:aibom:model:test",
      name: "test",
      providerId: "test",
      kind: "foundation-model",
      accessMode: "self-hosted",
      licence: "MIT",
      hashIsBlackBox: true,
    });
    expect(result.success).toBe(true);
  });

  it("accepts an API-mode model with no hash", () => {
    const result = AibomModelSchema.safeParse({
      id: "urn:aibom:model:claude-sonnet",
      name: "Claude Sonnet 4.6",
      providerId: "anthropic",
      kind: "foundation-model",
      accessMode: "api",
      licence: "Anthropic Usage Policy",
    });
    expect(result.success).toBe(true);
  });
});
