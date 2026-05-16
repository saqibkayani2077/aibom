/**
 * Verify an AI-BOM document against the v0.1 schema.
 *
 * Returns a structured result rather than throwing, so the CLI can map issues
 * directly to exit codes and the library can be used programmatically in CI.
 */

import { AibomDocumentSchema, type VerifyError, type VerifyResult } from "./schema.js";

export function verifyAibom(input: unknown): VerifyResult {
  const result = AibomDocumentSchema.safeParse(input);
  if (result.success) {
    return { valid: true, errors: [] };
  }

  const errors: VerifyError[] = result.error.issues.map((issue) => ({
    path: issue.path.length === 0 ? "(root)" : issue.path.join("."),
    message: issue.message,
  }));

  return { valid: false, errors };
}
