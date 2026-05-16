/**
 * JSON-LD serialisation + canonical SHA-256 helpers.
 *
 * "Canonical" here means JSON with object keys recursively sorted alphabetically
 * and no insignificant whitespace. The `canonicalHashSha256` and `signatures`
 * fields are excluded from the hash input, so the same document can be hashed
 * before and after signing without the hash changing.
 *
 * This is intentionally simple for v0.1. A future v0.2 will switch to RDF
 * dataset canonicalisation (URDNA2015) once we publish a JSON-LD context.
 */

import { createHash } from "node:crypto";
import type { AibomDocument } from "./schema.js";

/** Recursively sort object keys to produce a stable canonical form. */
function canonicalise(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalise);
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([k]) => k !== "canonicalHashSha256" && k !== "signatures")
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, canonicalise(v)] as const);
    return Object.fromEntries(entries);
  }
  return value;
}

/**
 * Compute the canonical SHA-256 hash over the document, excluding the
 * `canonicalHashSha256` and `signatures` fields.
 */
export function canonicalSha256(doc: AibomDocument): string {
  const canonical = canonicalise(doc);
  const json = JSON.stringify(canonical);
  return createHash("sha256").update(json, "utf8").digest("hex");
}

/**
 * Serialise an AI-BOM document to a pretty-printed JSON-LD string with the
 * canonical hash injected.
 */
export function serialiseJsonLd(doc: AibomDocument): string {
  const hash = canonicalSha256(doc);
  const withHash: AibomDocument = { ...doc, canonicalHashSha256: hash };
  return JSON.stringify(withHash, null, 2) + "\n";
}

/** Parse a JSON-LD string back into a plain object (no validation here). */
export function parseJsonLd(input: string): unknown {
  return JSON.parse(input);
}
