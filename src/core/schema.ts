/**
 * Zod schemas for the AI-BOM v0.1 document shape.
 *
 * These schemas are the runtime source of truth — `aibom verify` is a thin
 * wrapper that runs the document through `AibomDocumentSchema.safeParse`.
 *
 * Field-level required/optional choices follow `SPECIFICATION.md` §
 * "Required vs optional fields". Cross-field invariants (e.g. fine-tune
 * models must have a dataset) are enforced via `.superRefine`.
 */

import { z } from "zod";

// ---------- Primitives ----------

const urn = z
  .string()
  .min(1)
  .regex(/^urn:[a-z0-9][a-z0-9-]{0,31}:[^\s]+$/i, {
    message: "Identifier must be a URN (e.g. urn:aibom:model:my-model)",
  });

const isoDateTime = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), {
    message: "Must be an ISO-8601 date or datetime",
  });

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/, {
  message: "hashSha256 must be a 64-character lowercase hex string",
});

// ---------- Entities ----------

export const AibomSystemSchema = z.object({
  id: urn,
  name: z.string().min(1),
  version: z.string().min(1),
  purpose: z.string().min(1),
  riskClassification: z.string().min(1),
  operationalContext: z.string().optional(),
  humanOversight: z.string().optional(),
  intendedUsers: z.string().optional(),
  outOfScopeUses: z.array(z.string()).optional(),
  deploymentStartDate: isoDateTime.optional(),
  retirementPolicy: z
    .object({
      trigger: z.string().min(1),
      successorSystemId: urn.nullable().optional(),
    })
    .optional(),
});

export const ModelKindEnum = z.enum([
  "foundation-model",
  "fine-tune",
  "lora-adapter",
  "embedding-model",
  "classifier",
  "retrieval-model",
]);

export const AccessModeEnum = z.enum(["api", "self-hosted", "edge", "hybrid"]);

export const AibomModelSchema = z
  .object({
    id: urn,
    name: z.string().min(1),
    version: z.string().optional(),
    providerId: z.string().min(1),
    kind: ModelKindEnum,
    accessMode: AccessModeEnum,
    licence: z.string().min(1),
    hashSha256: sha256Hex.nullable().optional(),
    hashIsBlackBox: z.boolean().optional(),
    trainingDataSummary: z.string().optional(),
    evaluationReferences: z.array(urn).optional(),
    dataResidency: z.string().optional(),
    knowledgeCutoff: z.string().optional(),
  })
  .superRefine((m, ctx) => {
    // If the model is not API-accessed, we need an artefact hash for provenance.
    if (m.accessMode !== "api" && !m.hashSha256 && !m.hashIsBlackBox) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hashSha256"],
        message:
          "hashSha256 is required for non-API models unless hashIsBlackBox=true is explicitly declared",
      });
    }
  });

export const DatasetPurposeEnum = z.enum([
  "pre-training",
  "fine-tuning",
  "evaluation",
  "alignment",
  "retrieval-corpus",
]);

export const AibomDatasetSchema = z.object({
  id: urn,
  name: z.string().min(1),
  purpose: DatasetPurposeEnum,
  lineage: z.string().min(1),
  sizeRecords: z.number().int().nonnegative().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  creationDate: isoDateTime.optional(),
  licences: z.array(z.string().min(1)).optional(),
  consent: z.string().optional(),
  retentionPolicy: z.string().optional(),
  hashSha256: sha256Hex.optional(),
});

export const EvaluationKindEnum = z.enum([
  "capability",
  "safety-bias",
  "robustness",
  "privacy",
  "performance",
  "red-team",
]);

export const AibomEvaluationSchema = z.object({
  id: urn,
  modelId: urn,
  kind: EvaluationKindEnum,
  evaluationDate: isoDateTime.optional(),
  framework: z.string().optional(),
  results: z
    .array(
      z.object({
        metric: z.string().min(1),
        value: z.union([z.number(), z.string()]),
        threshold: z.string().optional(),
        pass: z.boolean().optional(),
      }),
    )
    .optional(),
  evidenceUrl: z.string().url().optional(),
});

export const DependencyKindEnum = z.enum([
  "library",
  "runtime",
  "hardware",
  "network-service",
]);

export const AibomDependencySchema = z.object({
  id: urn,
  kind: DependencyKindEnum,
  name: z.string().min(1),
  version: z.string().min(1),
  purl: z.string().optional(),
  licence: z.string().optional(),
});

export const PolicyKindEnum = z.enum([
  "usage",
  "human-oversight",
  "incident-response",
  "update",
  "retirement",
  "data-retention",
]);

export const AibomPolicySchema = z.object({
  id: urn,
  kind: PolicyKindEnum,
  owner: z.string().min(1),
  url: z.string().url().optional(),
});

export const SignatureAlgorithmEnum = z.enum([
  "Ed25519",
  "RS256",
  "RS384",
  "RS512",
]);

/**
 * Detached signature over the document's `canonicalHashSha256`. The hash input
 * deliberately excludes both the `signatures` array and the
 * `canonicalHashSha256` field itself (see `serialize.ts`) so that appending a
 * new signature does not invalidate prior signatures in a multi-party chain.
 *
 * The `publicKeyPem` is embedded in the signature entry. Key distribution /
 * revocation infrastructure (transparency log, KMS-backed signing) is out of
 * scope for v0.2 — see SPECIFICATION.md § Signing for the v0.3 roadmap.
 */
export const AibomSignatureSchema = z.object({
  signerId: z.string().min(1),
  signerEmail: z.string().email().optional(),
  signerRole: z.string().min(1).optional(),
  algorithm: SignatureAlgorithmEnum,
  publicKeyPem: z.string().min(1),
  signedAt: isoDateTime,
  /** Detached signature, base64url-encoded, computed over `canonicalHashSha256`. */
  signature: z.string().min(1),
});

// ---------- Document ----------

const REQUIRED_POLICY_KINDS = ["usage", "human-oversight", "incident-response"] as const;
const FINETUNE_KINDS = new Set(["fine-tune", "lora-adapter"]);

export const AibomDocumentSchema = z
  .object({
    "@context": z.string().url(),
    specVersion: z.literal("0.1"),
    documentId: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/i, {
      message: "documentId must be a urn:uuid:<uuid> identifier",
    }),
    createdAt: isoDateTime,
    createdBy: z.object({
      name: z.string().min(1),
      tool: z.string().min(1),
    }),
    canonicalHashSha256: sha256Hex.optional(),
    system: AibomSystemSchema,
    models: z.array(AibomModelSchema).min(1, "At least one model is required"),
    datasets: z.array(AibomDatasetSchema).optional().default([]),
    evaluations: z.array(AibomEvaluationSchema).optional().default([]),
    dependencies: z.array(AibomDependencySchema).optional().default([]),
    policies: z.array(AibomPolicySchema).optional().default([]),
    signatures: z.array(AibomSignatureSchema).optional().default([]),
  })
  .superRefine((doc, ctx) => {
    // Cross-field rule: fine-tune / lora-adapter models require at least one dataset
    const hasFinetune = doc.models.some((m) => FINETUNE_KINDS.has(m.kind));
    if (hasFinetune && (!doc.datasets || doc.datasets.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["datasets"],
        message:
          "At least one dataset is required when any model has kind 'fine-tune' or 'lora-adapter'",
      });
    }

    // Cross-field rule: required policy kinds must be present for v0.1 conformance
    const presentKinds = new Set((doc.policies ?? []).map((p) => p.kind));
    for (const required of REQUIRED_POLICY_KINDS) {
      if (!presentKinds.has(required)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["policies"],
          message: `Required policy of kind '${required}' is missing`,
        });
      }
    }

    // Cross-field rule: every evaluation's modelId must reference a declared model
    const modelIds = new Set(doc.models.map((m) => m.id));
    (doc.evaluations ?? []).forEach((evaluation, i) => {
      if (!modelIds.has(evaluation.modelId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["evaluations", i, "modelId"],
          message: `Evaluation references unknown modelId '${evaluation.modelId}'`,
        });
      }
    });
  });

// ---------- Inferred types ----------

export type AibomSystem = z.infer<typeof AibomSystemSchema>;
export type AibomModel = z.infer<typeof AibomModelSchema>;
export type AibomDataset = z.infer<typeof AibomDatasetSchema>;
export type AibomEvaluation = z.infer<typeof AibomEvaluationSchema>;
export type AibomDependency = z.infer<typeof AibomDependencySchema>;
export type AibomPolicy = z.infer<typeof AibomPolicySchema>;
export type AibomSignature = z.infer<typeof AibomSignatureSchema>;
export type AibomDocument = z.infer<typeof AibomDocumentSchema>;

export interface VerifyError {
  path: string;
  message: string;
}

export interface VerifyResult {
  valid: boolean;
  errors: VerifyError[];
}
