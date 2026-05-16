/**
 * Detached signing + verification for AI-BOM documents.
 *
 * Design notes:
 *   - Signatures are computed over the document's `canonicalHashSha256`, which
 *     is itself computed over the canonicalised JSON form of the document with
 *     the `signatures` array and `canonicalHashSha256` field excluded
 *     (see `serialize.ts`). This means a second signer can sign the same hash
 *     without invalidating the first signer's signature — provenance chains
 *     are append-only.
 *   - Algorithms supported in v0.2: Ed25519 (preferred) + RS256/RS384/RS512.
 *   - Keys are passed in as PEM strings; production deployments should keep
 *     private keys in HSM / KMS and never read them from disk. The `keygen`
 *     CLI helper is documented as dev-only.
 *   - Only `node:crypto` is used — no third-party crypto deps.
 */

import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import { canonicalSha256 } from "./serialize.js";
import type { AibomDocument, AibomSignature } from "./schema.js";
import { SignatureAlgorithmEnum } from "./schema.js";

export type SignatureAlgorithm =
  (typeof SignatureAlgorithmEnum)["options"][number];

/** Per-algorithm digest used with `crypto.sign` / `crypto.verify`. */
function digestForAlgorithm(algorithm: SignatureAlgorithm): string | null {
  switch (algorithm) {
    case "Ed25519":
      // Ed25519 uses its own internal hashing; the digest argument MUST be null.
      return null;
    case "RS256":
      return "sha256";
    case "RS384":
      return "sha384";
    case "RS512":
      return "sha512";
    default: {
      // Exhaustiveness check.
      const _exhaustive: never = algorithm;
      throw new Error(`Unsupported signature algorithm: ${String(_exhaustive)}`);
    }
  }
}

/** Infer the algorithm to use from a parsed key object. */
function inferAlgorithmFromKey(key: KeyObject): SignatureAlgorithm {
  const asymmetricKeyType = key.asymmetricKeyType;
  if (asymmetricKeyType === "ed25519") {
    return "Ed25519";
  }
  if (asymmetricKeyType === "rsa" || asymmetricKeyType === "rsa-pss") {
    // We default RSA keys to RS256. Callers wanting RS384/RS512 can pass the
    // algorithm explicitly to `signDocument`.
    return "RS256";
  }
  throw new Error(
    `Unsupported key type '${asymmetricKeyType ?? "unknown"}' — supported: ed25519, rsa`,
  );
}

/** Strip a PEM body so a public key can be compared by content, not whitespace. */
function normalisePem(pem: string): string {
  return pem.replace(/\s+/g, "");
}

export interface SignOptions {
  privateKeyPem: string;
  algorithm?: SignatureAlgorithm;
  signerId: string;
  signerEmail?: string;
  signerRole?: string;
  /** Override `signedAt` (default: now). Useful for deterministic tests. */
  signedAt?: string;
}

export interface SignatureVerificationResult {
  signerId: string;
  valid: boolean;
  reason?: string;
}

export interface VerifySignaturesResult {
  valid: boolean;
  results: SignatureVerificationResult[];
}

export interface LoadedPrivateKey {
  pem: string;
  algorithm: SignatureAlgorithm;
}

/**
 * Read a PEM private key from disk and sniff the algorithm from the key
 * parameters. Returns the raw PEM + the inferred algorithm.
 */
export async function loadPrivateKeyFromPath(
  path: string,
): Promise<LoadedPrivateKey> {
  const pem = await readFile(path, "utf8");
  const key = createPrivateKey(pem);
  const algorithm = inferAlgorithmFromKey(key);
  return { pem, algorithm };
}

/**
 * Sign a document and return a NEW document with the signature appended to
 * `signatures[]`. The input document is not mutated.
 *
 * The payload signed is the UTF-8 bytes of the canonical SHA-256 hex digest
 * of the document (see `canonicalSha256`). This is small (64 bytes) and
 * stable across re-serialisations.
 */
export function signDocument(
  doc: AibomDocument,
  opts: SignOptions,
): AibomDocument {
  const privateKey = createPrivateKey(opts.privateKeyPem);
  const algorithm = opts.algorithm ?? inferAlgorithmFromKey(privateKey);

  // The public key embedded in the signature is what verifiers will use.
  // We derive it from the private key so the caller doesn't have to pass both.
  const publicKeyPem = createPublicKey(privateKey)
    .export({ type: "spki", format: "pem" })
    .toString();

  const hash = canonicalSha256(doc);
  const payload = Buffer.from(hash, "utf8");

  const digest = digestForAlgorithm(algorithm);
  const signatureBytes = cryptoSign(digest, payload, privateKey);
  const signatureB64Url = signatureBytes.toString("base64url");

  const entry: AibomSignature = {
    signerId: opts.signerId,
    ...(opts.signerEmail ? { signerEmail: opts.signerEmail } : {}),
    ...(opts.signerRole ? { signerRole: opts.signerRole } : {}),
    algorithm,
    publicKeyPem,
    signedAt: opts.signedAt ?? new Date().toISOString(),
    signature: signatureB64Url,
  };

  return {
    ...doc,
    signatures: [...(doc.signatures ?? []), entry],
  };
}

/**
 * Verify EVERY signature on the document independently. Each entry is checked
 * against the document's current `canonicalHashSha256` (recomputed from the
 * document body — we do NOT trust any `canonicalHashSha256` field that may be
 * embedded in the document).
 *
 * Returns `{valid, results}`. `valid` is `false` if there are no signatures or
 * if any individual signature fails.
 */
export function verifySignatures(doc: AibomDocument): VerifySignaturesResult {
  const signatures = doc.signatures ?? [];
  if (signatures.length === 0) {
    return {
      valid: false,
      results: [
        {
          signerId: "(none)",
          valid: false,
          reason: "document has no signatures",
        },
      ],
    };
  }

  const hash = canonicalSha256(doc);
  const payload = Buffer.from(hash, "utf8");
  const results: SignatureVerificationResult[] = [];

  for (const entry of signatures) {
    const result = verifySingleSignature(entry, payload);
    results.push(result);
  }

  const allValid = results.every((r) => r.valid);
  return { valid: allValid, results };
}

function verifySingleSignature(
  entry: AibomSignature,
  payload: Buffer,
): SignatureVerificationResult {
  try {
    const publicKey = createPublicKey(entry.publicKeyPem);
    // Cross-check the embedded public key actually matches the declared algo.
    const declared = entry.algorithm;
    const inferred = inferAlgorithmFromKey(publicKey);
    if (declared === "Ed25519" && inferred !== "Ed25519") {
      return {
        signerId: entry.signerId,
        valid: false,
        reason: "public key type does not match declared Ed25519 algorithm",
      };
    }
    if (
      (declared === "RS256" || declared === "RS384" || declared === "RS512") &&
      inferred !== "RS256"
    ) {
      // inferAlgorithmFromKey collapses all RSA flavours into RS256; we only
      // care that the key is an RSA key here.
      return {
        signerId: entry.signerId,
        valid: false,
        reason: "public key type does not match declared RSA algorithm",
      };
    }

    let signatureBytes: Buffer;
    try {
      signatureBytes = Buffer.from(entry.signature, "base64url");
    } catch {
      return {
        signerId: entry.signerId,
        valid: false,
        reason: "signature is not valid base64url",
      };
    }

    const digest = digestForAlgorithm(declared);
    const ok = cryptoVerify(digest, payload, publicKey, signatureBytes);
    if (!ok) {
      return {
        signerId: entry.signerId,
        valid: false,
        reason: "signature does not verify against payload + embedded public key",
      };
    }
    return { signerId: entry.signerId, valid: true };
  } catch (err) {
    return {
      signerId: entry.signerId,
      valid: false,
      reason: `verification error: ${(err as Error).message}`,
    };
  }
}

export interface GeneratedKeyPair {
  privateKeyPem: string;
  publicKeyPem: string;
  algorithm: SignatureAlgorithm;
}

/**
 * Generate a fresh keypair for dev / smoke-testing. Production key management
 * (HSM / KMS / Sigstore-backed ephemeral keys) is out of scope for v0.2.
 */
export function generateKeyPair(
  algorithm: SignatureAlgorithm = "Ed25519",
): GeneratedKeyPair {
  if (algorithm === "Ed25519") {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    return {
      algorithm,
      privateKeyPem: privateKey
        .export({ type: "pkcs8", format: "pem" })
        .toString(),
      publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    };
  }

  // RSA flavours — modulus length 2048 by default. RS384 / RS512 are differences
  // in the digest used at signing time, not in the key itself, so we mint an
  // RSA-2048 key for all three.
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  return {
    algorithm,
    privateKeyPem: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

/** Utility for diagnostics — compares two PEMs ignoring whitespace differences. */
export function pemEquals(a: string, b: string): boolean {
  return normalisePem(a) === normalisePem(b);
}
