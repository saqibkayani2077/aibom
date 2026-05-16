/**
 * Shared type definitions for the aibom library.
 *
 * The runtime source of truth is the Zod schema in `core/schema.ts`; the types
 * exported here are inferred from that schema and re-exported for ergonomics.
 */

import type {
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
};

/** The placeholder JSON-LD context URL for AI-BOM v0.1 documents. */
export const AIBOM_CONTEXT_URL = "https://aibom.dev/spec/v0.1.jsonld";

/** Current AI-BOM specification version this library emits. */
export const AIBOM_SPEC_VERSION = "0.1";

/** Tool identifier embedded in `createdBy.tool` on generated documents. */
export const AIBOM_TOOL_ID = "aibom-cli/0.1.0";
