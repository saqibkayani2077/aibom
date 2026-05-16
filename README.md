# aibom — AI Bill of Materials

> The open standard + reference tooling for declaring, exchanging, and verifying AI Bills of Materials. Compatible with the SPDX 3.0 AI profile. Aligned with EU AI Act Article 13 + Article 17 + Annex IV, NIST AI RMF, and ISO 42001 implementation requirements.

[![Spec version](https://img.shields.io/badge/spec-v0.1--draft-blue)](./SPECIFICATION.md)
[![License](https://img.shields.io/badge/license-Apache_2.0-green)](./LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522-brightgreen)](https://nodejs.org)

## The problem

Every regulator and procurement team is converging on the requirement that AI systems ship with a structured manifest of:

- Models used (foundation + fine-tunes + adapters)
- Training data lineage (sources, licences, dates)
- Evaluation results (capability + safety + bias)
- Hardware + runtime dependencies
- Update + retirement policies

Today this lives in: a model card (informal), some spreadsheet rows (a vendor's procurement reply), and tribal knowledge (the lead ML engineer's brain). The first time you need to *prove* what's in your system — to an auditor, to a regulator, to a customer — none of that survives scrutiny.

SBOM solved this for software in 2021-2024 after Log4Shell forced the industry's hand. AI-BOM is solving the same problem for AI systems before the equivalent forcing event lands.

## Install

```bash
# Local install for project use
npm install --save-dev aibom

# Or global install for CLI use
npm install -g aibom
```

This is the **v0.1 reference implementation**. The CLI binary is `aibom`.

## Quickstart

```bash
# Generate an AI-BOM from a Hugging Face model repo
aibom generate --source huggingface:meta-llama/Llama-3.1-8B-Instruct --output my-model.aibom.jsonld

# Generate from a local LoRA adapter directory (reads adapter_config.json)
aibom generate --source lora:./path/to/lora-adapter --output adapter.aibom.jsonld

# Verify an AI-BOM document
aibom verify my-model.aibom.jsonld

# Inspect a document
aibom inspect my-model.aibom.jsonld

# Generate a dev signing keypair (do NOT use for production)
aibom keygen --algorithm Ed25519 --out-prefix mykey

# Sign an AI-BOM with the private key
aibom sign my-model.aibom.jsonld --key mykey.pem --signer-id my-org --signer-role "Integrator"

# Verify schema + every embedded signature
aibom verify my-model.aibom.jsonld --signature
```

`aibom verify` exits **0** on a valid document and **1** on a validation failure (suitable for CI gates). With `--signature` it additionally requires every signature in the document to verify against the recomputed canonical hash.

## What's in v0.1

| Adapter         | Status        | Notes                                                       |
|-----------------|---------------|-------------------------------------------------------------|
| `huggingface`   | Implemented   | Builds Model entry from HF repo URL or `org/name`           |
| `lora`          | Implemented   | Reads `adapter_config.json` from a local directory          |
| `openai`        | Stub          | Emits placeholder with TODO — not yet wired to OpenAI API   |
| `bedrock`       | Stub          | AWS Bedrock model invocation profile — placeholder          |
| `azure`         | Stub          | Azure AI Foundry deployment — placeholder                   |

See `SPECIFICATION.md` for the AI-BOM document shape and the regulator mapping (EU AI Act Annex IV / NIST AI RMF / ISO 42001 / SPDX 3.0 AI).

## Library use (TypeScript)

```ts
import { generateAibom, verifyAibom, AibomDocumentSchema } from "aibom";

const doc = await generateAibom({ source: "huggingface:meta-llama/Llama-3.1-8B-Instruct" });
const result = verifyAibom(doc);
if (!result.valid) {
  console.error(result.errors);
  process.exit(1);
}
```

## Why this exists, and the timeline pressure

- **EU AI Act**: Articles 13 + 17 + Annex IV implicitly require documentation that *is* an AI-BOM. Enforcement window 2026-2028.
- **NIST AI RMF v2** (publication expected 2026-2027): documentation as a control category.
- **ISO 42001** (published 2023, implementation guides ongoing): AI management system requires inventory of AI systems with attributes that map directly to AI-BOM fields.
- **Enterprise procurement** (Q3 2026 onwards): RFPs are increasingly expected to request a model manifest. Vendors are hand-writing one per RFP today; in 18 months it'll be a standard required attachment.

## Roadmap

- v0.2 (current): real adapters for OpenAI / Bedrock / Azure; in-document detached signing (Ed25519 + RS256/384/512) with `aibom sign` / `aibom verify --signature` / `aibom keygen`; `aibom diff`; conformance test suite
- v0.3: Sigstore / cosign integration (Fulcio-issued ephemeral certs + Rekor transparency log); multi-party provenance signing chain with attestation transparency log; attestation inlining; published JSON-LD context at `https://aibom.dev/spec/v0.1.jsonld`
- v0.x: redaction modes for confidential AI-BOMs; continuous-evaluation feeds

## Contributing

PRs welcome. Spec governance via GitHub Discussions. Major-version decisions via Spec Working Group (forming Q3 2026).

## Licence

Apache 2.0 — see [LICENSE](./LICENSE).

## Cite this

```
Kayani, S. (2026). aibom: The AI Bill of Materials standard + reference toolkit. v0.1.
```
