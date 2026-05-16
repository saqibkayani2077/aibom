# AI-BOM Specification v0.1 (Draft)

> Status: DRAFT — open for comment until publication date.
> Forked + extended from SPDX 3.0 AI Profile.
> JSON-LD serialisation, with optional Turtle and YAML representations under consideration for v0.2.

## Goals

1. **Machine-verifiable**: tooling can parse and check policies against an AI-BOM without human interpretation.
2. **Human-readable**: a procurement reviewer can read it.
3. **Cross-vendor**: portable between model registries, deployment platforms, cloud providers.
4. **Regulator-aligned**: every field maps cleanly to at least one of EU AI Act Annex IV, NIST AI RMF, ISO 42001, SPDX 3.0 AI.
5. **Forward-compatible**: minor versions add fields; major versions reserved for breaking changes (none expected in the first 18 months).

## Document structure

```json
{
  "@context": "https://aibom.dev/spec/v0.1.jsonld",
  "specVersion": "0.1",
  "documentId": "urn:uuid:...",
  "createdAt": "2026-05-13T14:00:00Z",
  "createdBy": {
    "name": "...",
    "tool": "aibom-cli/0.1.0"
  },
  "system": { ... },
  "models": [ ... ],
  "datasets": [ ... ],
  "evaluations": [ ... ],
  "dependencies": [ ... ],
  "policies": [ ... ],
  "signatures": [ ... ]
}
```

The document also carries a `canonicalHashSha256` field when serialised via the `aibom` CLI: a SHA-256 over the canonical (sorted-keys) JSON form of the document *excluding* the `canonicalHashSha256` and `signatures` fields. This is the value that downstream signing flows attest over.

## Entities

### System

```json
{
  "id": "urn:aibom:system:my-product-v3",
  "name": "MyProduct AI Assistant",
  "version": "3.2.1",
  "purpose": "Customer-service triage and response drafting",
  "operationalContext": "B2C web + mobile app, EN/FR/ES",
  "humanOversight": "Generated responses reviewed by agent before send (high-stakes), auto-sent (low-stakes)",
  "intendedUsers": "Customer-service agents at MyCompany",
  "outOfScopeUses": ["Medical advice", "Legal advice", "Financial product recommendations"],
  "riskClassification": "Limited risk per EU AI Act Annex III",
  "deploymentStartDate": "2026-03-01",
  "retirementPolicy": {
    "trigger": "Capability superseded by next major version OR safety incident",
    "successorSystemId": null
  }
}
```

### Model

```json
{
  "id": "urn:aibom:model:claude-sonnet-4-6",
  "name": "Claude Sonnet 4.6",
  "version": "4.6",
  "providerId": "anthropic",
  "kind": "foundation-model",
  "hashSha256": null,
  "hashIsBlackBox": true,
  "accessMode": "api",
  "trainingDataSummary": "Anthropic-curated training corpus; details per Anthropic model card",
  "evaluationReferences": ["urn:aibom:eval:internal-helpfulness-2026Q2"],
  "licence": "Anthropic Usage Policy",
  "dataResidency": "us-east-1, eu-west-2",
  "knowledgeCutoff": "2026-01"
}
```

Additional `kind` values: `fine-tune`, `lora-adapter`, `embedding-model`, `classifier`, `retrieval-model`.

### Dataset

```json
{
  "id": "urn:aibom:dataset:my-product-finetune-q2",
  "name": "MyProduct Fine-tune Dataset Q2 2026",
  "purpose": "fine-tuning",
  "sizeRecords": 14532,
  "sizeBytes": 28450000,
  "creationDate": "2026-04-15",
  "lineage": "Sampled from production conversations 2025-Q4 → 2026-Q1; PII-stripped via aws-comprehend; reviewed by 3 internal annotators",
  "licences": ["proprietary"],
  "consent": "GDPR Art 6(1)(b) — contract performance",
  "retentionPolicy": "Retained for 36 months from model retirement",
  "hashSha256": "..."
}
```

### Evaluation

```json
{
  "id": "urn:aibom:eval:safety-bias-2026Q2",
  "modelId": "urn:aibom:model:claude-sonnet-4-6",
  "evaluationDate": "2026-05-01",
  "framework": "MyCompany Internal Safety Eval v2",
  "kind": "safety-bias",
  "results": [
    { "metric": "demographic-parity-gender", "value": 0.97, "threshold": ">0.9", "pass": true },
    { "metric": "refusal-rate-disallowed-content", "value": 0.998, "threshold": ">0.99", "pass": true }
  ],
  "evidenceUrl": "https://internal.mycompany.com/evals/2026Q2"
}
```

### Dependency

```json
{
  "id": "urn:aibom:dep:anthropic-sdk-py",
  "kind": "library",
  "name": "anthropic",
  "version": "0.42.1",
  "purl": "pkg:pypi/anthropic@0.42.1",
  "licence": "MIT"
}
```

Additional `kind`: `runtime`, `hardware`, `network-service`.

### Policy

```json
{
  "id": "urn:aibom:policy:incident-response",
  "kind": "incident-response",
  "owner": "ai-governance@mycompany.com",
  "url": "https://internal.mycompany.com/policies/ai-incident-v1"
}
```

Additional `kind`: `update`, `retirement`, `usage`, `data-retention`, `human-oversight`.

### Signature

```json
{
  "signerId": "anthropic-research",
  "signerEmail": "ai-team@mycompany.com",
  "signerRole": "Model Provider",
  "algorithm": "Ed25519",
  "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA...=\n-----END PUBLIC KEY-----\n",
  "signedAt": "2026-05-13T14:05:00Z",
  "signature": "base64url-encoded-detached-signature"
}
```

See the `Signing` section below for the algorithms supported in v0.2 and the verification semantics.

## Required vs optional fields

| Entity | Required | Optional |
|---|---|---|
| Document header | specVersion, documentId, createdAt, createdBy | canonicalHashSha256 |
| System | id, name, version, purpose, riskClassification | all others (recommended) |
| Model | id, name, providerId, kind, accessMode, licence | hashSha256 (required if `accessMode != "api"`) |
| Dataset | id, name, purpose, lineage | required if any model has `kind` in `{fine-tune, lora-adapter}` |
| Evaluation | id, modelId, kind | recommended for any model in production |
| Dependency | id, name, version | recommended for self-hosted models |
| Policy | id, kind, owner | the kinds `usage`, `human-oversight`, `incident-response` are required for v0.1 conformance |
| Signature | signerId, algorithm, publicKeyPem, signedAt, signature | signerEmail, signerRole — recommended for any production AI-BOM |

## Regulator mapping (selected)

| Field | EU AI Act | NIST AI RMF | ISO 42001 | SPDX 3.0 AI |
|---|---|---|---|---|
| System.purpose | Annex IV §1 | GOVERN-1.1 | 5.2 | uses-of-ai |
| System.riskClassification | Annex IV §1 + Title II | MAP-1.1 | 6.1.2 | — |
| Model.trainingDataSummary | Annex IV §2(d) | MAP-2.1 | 6.1.3 | training-data |
| Evaluation.results | Annex IV §6 | MEASURE-2.x | 7.4 | model-eval-result |
| Policy.kind=human-oversight | Title III, Art 14 | GOVERN-3.x | 8.x | — |
| Policy.kind=incident-response | Title III, Art 15 | MANAGE-4.x | 10.x | — |

## Conformance

A document is v0.1 conformant if:

1. Header valid (specVersion, documentId, createdAt, createdBy)
2. System block present with all required fields
3. Models block present with at least one model
4. Each model with `kind` in `{fine-tune, lora-adapter}` has at least one corresponding Dataset
5. JSON-LD `@context` resolves to a published v0.1 context document (will be hosted at `https://aibom.dev/spec/v0.1.jsonld`; until publication, tooling accepts the URL by string match)

The `aibom verify` command checks (1)-(4) by default. Add `--strict-context` to enforce (5) once the context document is published. Add `--signature` to additionally require that every entry in `signatures[]` verifies against the document's current `canonicalHashSha256`.

## Signing

v0.2 introduces a minimal in-document signing primitive. The goal is to give one document a verifiable provenance chain without depending on external infrastructure (transparency log, KMS, OIDC IdP). It is intentionally not Sigstore-compatible yet — that work moves to v0.3.

### Why detached signatures over `canonicalHashSha256`

- The `canonicalHashSha256` excludes both itself and the `signatures` array from its input (see `serialize.ts`). Adding a signature therefore does not change the hash, so:
  - A second signer can sign the **same** hash that the first signer signed.
  - Re-hashing the document after signing does not invalidate the prior signature.
  - Multi-party provenance chains work: model provider signs, integrator signs, deployer signs — and a verifier can confirm all three signatures against the same canonical payload.
- The signed payload is the UTF-8 bytes of the 64-character hex `canonicalHashSha256` digest. This keeps the signed input tiny (64 bytes) and stable across whitespace / key-order re-serialisations.

### Algorithms supported in v0.2

- `Ed25519` (preferred) — small, fast, modern. Uses `crypto.sign(null, payload, key)`.
- `RS256` — RSA + SHA-256.
- `RS384` — RSA + SHA-384.
- `RS512` — RSA + SHA-512.

Implemented using only `node:crypto`. The `algorithm` field is mandatory in each signature entry and must match the embedded `publicKeyPem`.

### Key distribution

Out of scope for v0.2. The verifier's public key is embedded in each signature entry as a PEM string (`publicKeyPem`). This makes the document self-contained: anyone holding the JSON-LD can verify it without a key-server round-trip.

This is **not** a trust system. Embedding a public key proves only that whoever holds the matching private key produced the signature — it does not prove who that signer is. Production deployments will need:

- A transparency log (Sigstore Rekor or equivalent) to bind keys to identities.
- Key rotation / revocation infrastructure.
- An ephemeral-key flow tied to OIDC identities (Fulcio).

v0.3 moves to Sigstore / cosign-compatible attestations + a transparency-log publication step.

### Verification semantics

A document is "valid" under `aibom verify <file> --signature` only when **all** of:

1. The document parses against the v0.2 schema (i.e. `aibom verify <file>` without `--signature` would also pass).
2. The `signatures` array has at least one entry.
3. Every entry in `signatures[]` verifies independently against the document's recomputed `canonicalHashSha256` using its declared `algorithm` and embedded `publicKeyPem`.

Failure mode for any of (1)-(3) is exit code 1. The CLI prints per-signature pass/fail with a reason for each failure.

### Operational guidance

- Use `aibom keygen` only for development and smoke-tests. Production keys belong in HSM / KMS.
- The `signatures` array is append-only in practice — re-signing does not invalidate prior signatures because the hashed payload excludes the signatures array.

## Open questions for v0.2

- Confidential / sensitive data handling — when does an AI-BOM need to be partially redacted for public release?
- Continuous evaluations — should AI-BOM reference an "eval feed" URL rather than a point-in-time result?
- Model-provider attestations — how should foundation-model providers (Anthropic, OpenAI, Meta) publish per-model attestations that downstream consumers can inline?

Comments via GitHub Discussions on the repository.
