/**
 * Public library surface for `aibom`. Import paths follow:
 *
 *   import { generateAibom, verifyAibom, AibomDocumentSchema } from "aibom";
 *
 * The CLI in `src/cli.ts` is a thin wrapper around these exports.
 */

export { generateAibom } from "./core/generate.js";
export { verifyAibom } from "./core/verify.js";
export {
  canonicalSha256,
  serialiseJsonLd,
  parseJsonLd,
} from "./core/serialize.js";
export {
  AibomDocumentSchema,
  AibomSystemSchema,
  AibomModelSchema,
  AibomDatasetSchema,
  AibomEvaluationSchema,
  AibomDependencySchema,
  AibomPolicySchema,
  AibomSignatureSchema,
  SignatureAlgorithmEnum,
} from "./core/schema.js";
export {
  signDocument,
  verifySignatures,
  loadPrivateKeyFromPath,
  generateKeyPair,
} from "./core/sign.js";
export type {
  SignOptions,
  SignatureAlgorithm,
  SignatureVerificationResult,
  VerifySignaturesResult,
  LoadedPrivateKey,
  GeneratedKeyPair,
} from "./core/sign.js";
export { listAdapters, dispatchAdapter } from "./adapters/index.js";
export type {
  AibomDocument,
  AibomSystem,
  AibomModel,
  AibomDataset,
  AibomEvaluation,
  AibomDependency,
  AibomPolicy,
  AibomSignature,
  VerifyResult,
} from "./core/schema.js";
export {
  AIBOM_CONTEXT_URL,
  AIBOM_SPEC_VERSION,
  AIBOM_TOOL_ID,
} from "./types.js";
