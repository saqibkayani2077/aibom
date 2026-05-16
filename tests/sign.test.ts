/**
 * Sign + verify tests for the AI-BOM CLI.
 *
 * We mint fresh keypairs at runtime via `crypto.generateKeyPairSync` so the
 * suite has no checked-in key material. The fixture document is mutated
 * locally per test; loadFixture() returns a fresh deep clone each time.
 */

import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import {
  signDocument,
  verifySignatures,
  generateKeyPair,
} from "../src/core/sign.js";
import { verifyAibom } from "../src/core/verify.js";
import type { AibomDocument, AibomSignature } from "../src/core/schema.js";

const FIXTURE = resolve(__dirname, "fixtures/example-aibom.jsonld");

async function loadFixture(): Promise<AibomDocument> {
  const raw = await readFile(FIXTURE, "utf8");
  // Deep clone via JSON so each test gets an isolated copy.
  return JSON.parse(raw) as AibomDocument;
}

function ed25519PemPair(): { privateKeyPem: string; publicKeyPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

function rsa2048PemPair(): { privateKeyPem: string; publicKeyPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  return {
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

describe("signDocument + verifySignatures", () => {
  it("round-trips a signature using Ed25519", async () => {
    const doc = await loadFixture();
    const { privateKeyPem } = ed25519PemPair();
    const signed = signDocument(doc, {
      privateKeyPem,
      signerId: "anthropic-research",
      signerRole: "Model Provider",
    });

    // Document still passes schema validation after signing.
    expect(verifyAibom(signed).valid).toBe(true);

    const result = verifySignatures(signed);
    expect(result.valid).toBe(true);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]!.signerId).toBe("anthropic-research");
    expect(result.results[0]!.valid).toBe(true);

    // Sanity: algorithm + payload encoding are what we expect.
    const entry = signed.signatures![0]!;
    expect(entry.algorithm).toBe("Ed25519");
    expect(entry.signature).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
  });

  it("round-trips a signature using RSA-2048 / RS256", async () => {
    const doc = await loadFixture();
    const { privateKeyPem } = rsa2048PemPair();
    const signed = signDocument(doc, {
      privateKeyPem,
      algorithm: "RS256",
      signerId: "integrator-corp",
      signerEmail: "ops@integrator.example",
      signerRole: "Integrator",
    });

    expect(verifyAibom(signed).valid).toBe(true);
    const result = verifySignatures(signed);
    expect(result.valid).toBe(true);
    expect(result.results[0]!.valid).toBe(true);
    expect(signed.signatures![0]!.algorithm).toBe("RS256");
    expect(signed.signatures![0]!.signerEmail).toBe("ops@integrator.example");
  });

  it("fails verification when the payload is tampered after signing", async () => {
    const doc = await loadFixture();
    const { privateKeyPem } = ed25519PemPair();
    const signed = signDocument(doc, {
      privateKeyPem,
      signerId: "anthropic-research",
    });

    // Tamper with the document body. Because the canonical hash excludes
    // signatures, but DOES include system.name etc., the signature must fail.
    const tampered: AibomDocument = {
      ...signed,
      system: { ...signed.system, name: "Tampered name" },
    };

    const result = verifySignatures(tampered);
    expect(result.valid).toBe(false);
    expect(result.results[0]!.valid).toBe(false);
    expect(result.results[0]!.reason).toMatch(/does not verify/);
  });

  it("fails verification when the signature value is replaced with garbage", async () => {
    const doc = await loadFixture();
    const { privateKeyPem } = ed25519PemPair();
    const signed = signDocument(doc, {
      privateKeyPem,
      signerId: "anthropic-research",
    });

    const corrupted: AibomDocument = {
      ...signed,
      signatures: [
        {
          ...(signed.signatures![0] as AibomSignature),
          // 64 random base64url characters that won't decode to a real sig.
          signature: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        },
      ],
    };

    const result = verifySignatures(corrupted);
    expect(result.valid).toBe(false);
    expect(result.results[0]!.valid).toBe(false);
  });

  it("supports a two-party signing chain (model provider + integrator)", async () => {
    const doc = await loadFixture();
    const provider = ed25519PemPair();
    const integrator = rsa2048PemPair();

    const signedOnce = signDocument(doc, {
      privateKeyPem: provider.privateKeyPem,
      signerId: "anthropic-research",
      signerRole: "Model Provider",
    });
    const signedTwice = signDocument(signedOnce, {
      privateKeyPem: integrator.privateKeyPem,
      algorithm: "RS256",
      signerId: "integrator-corp",
      signerRole: "Integrator",
    });

    expect(signedTwice.signatures).toHaveLength(2);
    const result = verifySignatures(signedTwice);
    expect(result.valid).toBe(true);
    expect(result.results).toHaveLength(2);
    expect(result.results.map((r) => r.signerId)).toEqual([
      "anthropic-research",
      "integrator-corp",
    ]);
    expect(result.results.every((r) => r.valid)).toBe(true);
  });

  it("handles missing-signature case cleanly (no throw, valid=false)", async () => {
    const doc = await loadFixture();
    // Fixture has signatures: []
    const result = verifySignatures(doc);
    expect(result.valid).toBe(false);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]!.signerId).toBe("(none)");
    expect(result.results[0]!.reason).toMatch(/no signatures/);
  });

  it("generateKeyPair produces a usable Ed25519 keypair", async () => {
    const doc = await loadFixture();
    const pair = generateKeyPair("Ed25519");
    expect(pair.algorithm).toBe("Ed25519");
    expect(pair.privateKeyPem).toContain("BEGIN PRIVATE KEY");
    expect(pair.publicKeyPem).toContain("BEGIN PUBLIC KEY");

    const signed = signDocument(doc, {
      privateKeyPem: pair.privateKeyPem,
      signerId: "keygen-test",
    });
    expect(verifySignatures(signed).valid).toBe(true);
  });
});
