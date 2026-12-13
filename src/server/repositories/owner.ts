/**
 * Canonical owner key normalization for multi-user data isolation.
 * Throws if an authenticated owner identity is missing or blank so
 * repository calls can never silently fall back to unscoped queries.
 */
export function requireOwnerKey(uploadedBy: string): string {
  const normalized = uploadedBy.trim().toLowerCase();
  if (!normalized) {
    throw new Error("Owner identity (uploadedBy) is required");
  }
  return normalized;
}
