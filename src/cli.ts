#!/usr/bin/env node
/**
 * `aibom` CLI entrypoint.
 *
 * Surface (v0.2):
 *   aibom generate --source <adapter>:<id> [--output <file>]
 *   aibom verify <file> [--signature]
 *   aibom sign <file> --key <pem> --signer-id <id> [--signer-email <e>] [--signer-role <r>] [--output <p>]
 *   aibom keygen [--algorithm Ed25519|RS256] [--out-prefix <prefix>]
 *   aibom inspect <file>
 *   aibom adapters
 *
 * Exit codes:
 *   0  success / valid
 *   1  validation failure / runtime error
 *   2  bad CLI usage (handled by commander)
 */

import { readFile, writeFile, chmod } from "node:fs/promises";
import { resolve } from "node:path";
import { Command } from "commander";
import { generateAibom } from "./core/generate.js";
import { verifyAibom } from "./core/verify.js";
import { parseJsonLd, serialiseJsonLd } from "./core/serialize.js";
import {
  loadPrivateKeyFromPath,
  signDocument,
  verifySignatures,
  generateKeyPair,
  type SignatureAlgorithm,
} from "./core/sign.js";
import type { AibomDocument } from "./core/schema.js";
import { listAdapters } from "./adapters/index.js";

const program = new Command();

program
  .name("aibom")
  .description(
    "AI Bill of Materials (AI-BOM) CLI — generate and verify AI-BOM documents against the v0.1 specification.",
  )
  .version("0.1.0");

program
  .command("generate")
  .description("Generate an AI-BOM document from a model source.")
  .requiredOption(
    "-s, --source <adapter:id>",
    "Model source, e.g. 'huggingface:meta-llama/Llama-3.1-8B-Instruct' or 'lora:./adapter-dir'",
  )
  .option(
    "-o, --output <path>",
    "Output path for the AI-BOM JSON-LD document (defaults to stdout)",
  )
  .action(
    async (opts: { source: string; output?: string }) => {
      try {
        const doc = await generateAibom({ source: opts.source });
        const serialised = serialiseJsonLd(doc);
        if (opts.output) {
          await writeFile(resolve(opts.output), serialised, "utf8");
          process.stderr.write(`Wrote ${opts.output}\n`);
        } else {
          process.stdout.write(serialised);
        }
      } catch (err) {
        process.stderr.write(`aibom generate failed: ${(err as Error).message}\n`);
        process.exit(1);
      }
    },
  );

program
  .command("verify")
  .description("Verify an AI-BOM document against the v0.1 schema (and optionally its signatures).")
  .argument("<file>", "Path to the AI-BOM JSON-LD document")
  .option(
    "--signature",
    "Also verify every signature in the document. Exits 1 if any signature is invalid or if the document is unsigned.",
    false,
  )
  .action(async (file: string, opts: { signature?: boolean }) => {
    try {
      const raw = await readFile(resolve(file), "utf8");
      const parsed = parseJsonLd(raw);
      const result = verifyAibom(parsed);
      if (!result.valid) {
        process.stdout.write(`FAIL  ${file} has ${result.errors.length} validation error(s):\n`);
        for (const err of result.errors) {
          process.stdout.write(`  - ${err.path}: ${err.message}\n`);
        }
        process.exit(1);
      }

      if (!opts.signature) {
        process.stdout.write(`PASS  ${file} is a valid AI-BOM v0.1 document.\n`);
        process.exit(0);
      }

      // --signature: also verify every embedded signature.
      const doc = parsed as AibomDocument;
      const sigResult = verifySignatures(doc);
      process.stdout.write(`Schema: PASS\n`);
      process.stdout.write(`Signatures: ${sigResult.results.length} found\n`);
      for (const r of sigResult.results) {
        const status = r.valid ? "valid  " : "INVALID";
        const tail = r.valid ? "" : ` — ${r.reason ?? "unknown reason"}`;
        process.stdout.write(`  - ${r.signerId}: ${status}${tail}\n`);
      }
      if (sigResult.valid) {
        process.stdout.write(`PASS  ${file} schema + all signatures verify.\n`);
        process.exit(0);
      }
      process.stdout.write(`FAIL  ${file} has invalid or missing signatures.\n`);
      process.exit(1);
    } catch (err) {
      process.stderr.write(`aibom verify failed: ${(err as Error).message}\n`);
      process.exit(1);
    }
  });

program
  .command("sign")
  .description(
    "Sign an AI-BOM document with a private key. The signature is appended to the `signatures` array; the canonical hash is unchanged.",
  )
  .argument("<file>", "Path to the AI-BOM JSON-LD document")
  .requiredOption("-k, --key <path>", "Path to a PEM-encoded private key (Ed25519 or RSA)")
  .requiredOption("--signer-id <id>", "Free-form signer identifier (e.g. organisation or UUID)")
  .option("--signer-email <email>", "RFC 5322 email for the signer")
  .option("--signer-role <role>", "Role label (e.g. 'Model Provider', 'Integrator', 'Deployer')")
  .option(
    "-o, --output <path>",
    "Output path for the signed document (defaults to in-place edit of <file>)",
  )
  .action(
    async (
      file: string,
      opts: {
        key: string;
        signerId: string;
        signerEmail?: string;
        signerRole?: string;
        output?: string;
      },
    ) => {
      try {
        const inputPath = resolve(file);
        const raw = await readFile(inputPath, "utf8");
        const parsed = parseJsonLd(raw);
        const schemaResult = verifyAibom(parsed);
        if (!schemaResult.valid) {
          process.stderr.write(
            `aibom sign refused: document fails schema validation. Run 'aibom verify' for details.\n`,
          );
          process.exit(1);
        }

        const { pem, algorithm } = await loadPrivateKeyFromPath(resolve(opts.key));
        const signed = signDocument(parsed as AibomDocument, {
          privateKeyPem: pem,
          algorithm,
          signerId: opts.signerId,
          signerEmail: opts.signerEmail,
          signerRole: opts.signerRole,
        });

        const serialised = serialiseJsonLd(signed);
        const outPath = opts.output ? resolve(opts.output) : inputPath;
        await writeFile(outPath, serialised, "utf8");
        process.stderr.write(
          `Signed ${file} with ${algorithm} as signer '${opts.signerId}' -> ${opts.output ?? file}\n`,
        );
        process.exit(0);
      } catch (err) {
        process.stderr.write(`aibom sign failed: ${(err as Error).message}\n`);
        process.exit(1);
      }
    },
  );

program
  .command("keygen")
  .description(
    "Generate a fresh signing keypair for dev / smoke-testing only. Production key management belongs in HSM / KMS.",
  )
  .option(
    "-a, --algorithm <alg>",
    "Algorithm: Ed25519 (default) | RS256 | RS384 | RS512",
    "Ed25519",
  )
  .option(
    "-p, --out-prefix <prefix>",
    "Output path prefix; writes <prefix>.pem (private) + <prefix>.pub.pem (public)",
    "aibom-key",
  )
  .action(async (opts: { algorithm: string; outPrefix: string }) => {
    try {
      const allowed: SignatureAlgorithm[] = ["Ed25519", "RS256", "RS384", "RS512"];
      if (!allowed.includes(opts.algorithm as SignatureAlgorithm)) {
        process.stderr.write(
          `aibom keygen: unsupported algorithm '${opts.algorithm}'. Supported: ${allowed.join(", ")}\n`,
        );
        process.exit(1);
      }
      const algorithm = opts.algorithm as SignatureAlgorithm;
      const pair = generateKeyPair(algorithm);

      const privPath = resolve(`${opts.outPrefix}.pem`);
      const pubPath = resolve(`${opts.outPrefix}.pub.pem`);
      await writeFile(privPath, pair.privateKeyPem, "utf8");
      await writeFile(pubPath, pair.publicKeyPem, "utf8");
      // Best-effort chmod 0600 on the private key. No-op on Windows.
      try {
        await chmod(privPath, 0o600);
      } catch {
        // Ignore platforms where chmod is not meaningful.
      }
      process.stderr.write(
        `Wrote ${algorithm} keypair: ${privPath} (private, mode 0600) + ${pubPath} (public)\n`,
      );
      process.stderr.write(
        `WARNING: dev / smoke-testing only. Use HSM / KMS for production.\n`,
      );
      process.exit(0);
    } catch (err) {
      process.stderr.write(`aibom keygen failed: ${(err as Error).message}\n`);
      process.exit(1);
    }
  });

program
  .command("inspect")
  .description("Print a human-readable summary of an AI-BOM document.")
  .argument("<file>", "Path to the AI-BOM JSON-LD document")
  .action(async (file: string) => {
    try {
      const raw = await readFile(resolve(file), "utf8");
      const doc = parseJsonLd(raw) as Record<string, unknown>;
      const system = (doc["system"] ?? {}) as Record<string, unknown>;
      const models = (doc["models"] ?? []) as Array<Record<string, unknown>>;
      const datasets = (doc["datasets"] ?? []) as Array<unknown>;
      const evals = (doc["evaluations"] ?? []) as Array<unknown>;
      const policies = (doc["policies"] ?? []) as Array<Record<string, unknown>>;

      process.stdout.write(`AI-BOM ${doc["specVersion"]}  ${doc["documentId"]}\n`);
      process.stdout.write(`  created: ${doc["createdAt"]}\n`);
      process.stdout.write(
        `  system : ${system["name"] ?? "(none)"} v${system["version"] ?? "?"} — risk: ${system["riskClassification"] ?? "?"}\n`,
      );
      process.stdout.write(`  models : ${models.length}\n`);
      for (const m of models) {
        process.stdout.write(
          `    - ${m["name"]} [${m["kind"]}, ${m["accessMode"]}] licence=${m["licence"]}\n`,
        );
      }
      process.stdout.write(`  datasets   : ${datasets.length}\n`);
      process.stdout.write(`  evaluations: ${evals.length}\n`);
      process.stdout.write(
        `  policies   : ${policies.length} (${policies.map((p) => p["kind"]).join(", ") || "none"})\n`,
      );
      if (doc["canonicalHashSha256"]) {
        process.stdout.write(`  canonical SHA-256: ${doc["canonicalHashSha256"]}\n`);
      }
    } catch (err) {
      process.stderr.write(`aibom inspect failed: ${(err as Error).message}\n`);
      process.exit(1);
    }
  });

program
  .command("adapters")
  .description("List available source adapters.")
  .action(() => {
    for (const name of listAdapters()) {
      process.stdout.write(`${name}\n`);
    }
  });

program.parseAsync(process.argv).catch((err: Error) => {
  process.stderr.write(`aibom: ${err.message}\n`);
  process.exit(1);
});
