/**
 * Canonical serialisation + hash tests.
 *
 * The contract we care about: re-ordering object keys must NOT change the
 * canonical hash, and adding a `signatures` block must NOT change it either.
 */

import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  canonicalSha256,
  serialiseJsonLd,
  parseJsonLd,
} from "../src/core/serialize.js";
import type { AibomDocument } from "../src/core/schema.js";

const FIXTURE = resolve(__dirname, "fixtures/example-aibom.jsonld");

async function loadFixture(): Promise<AibomDocument> {
  const raw = await readFile(FIXTURE, "utf8");
  return JSON.parse(raw) as AibomDocument;
}

describe("canonicalSha256", () => {
  it("produces a 64-char lowercase hex hash", async () => {
    const doc = await loadFixture();
    const hash = canonicalSha256(doc);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("is invariant under object-key reordering", async () => {
    const doc = await loadFixture();
    const reordered: AibomDocument = {
      // Re-build in different key order; values identical.
      signatures: doc.signatures,
      policies: doc.policies,
      dependencies: doc.dependencies,
      evaluations: doc.evaluations,
      datasets: doc.datasets,
      models: doc.models,
      system: doc.system,
      createdBy: doc.createdBy,
      createdAt: doc.createdAt,
      documentId: doc.documentId,
      specVersion: doc.specVersion,
      "@context": doc["@context"],
    };
    expect(canonicalSha256(reordered)).toBe(canonicalSha256(doc));
  });

  it("excludes signatures and canonicalHashSha256 from the hash input", async () => {
    const doc = await loadFixture();
    const before = canonicalSha256(doc);
    const after = canonicalSha256({
      ...doc,
      canonicalHashSha256: "deadbeef".repeat(8),
      signatures: [
        {
          signerId: "alice@example.com",
          algorithm: "Ed25519",
          publicKeyPem:
            "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n-----END PUBLIC KEY-----\n",
          signedAt: "2026-05-13T15:00:00Z",
          signature: "ZmFrZXNpZw",
        },
      ],
    });
    expect(after).toBe(before);
  });
});

describe("serialiseJsonLd / parseJsonLd round-trip", () => {
  it("emits valid JSON containing the canonical hash and survives a parse", async () => {
    const doc = await loadFixture();
    const text = serialiseJsonLd(doc);
    const parsed = parseJsonLd(text) as AibomDocument & {
      canonicalHashSha256?: string;
    };
    expect(parsed.canonicalHashSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(parsed["@context"]).toBe(doc["@context"]);
    expect(parsed.models[0]!.id).toBe(doc.models[0]!.id);
  });
});
