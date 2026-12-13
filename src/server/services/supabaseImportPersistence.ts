import "server-only";
import {
  commitImport,
  getBatchById,
  getBatchResults,
  getCachedMapping,
  saveCachedMapping,
} from "../repositories/importRepo";
import { requireOwnerKey } from "../repositories/owner";
import { getSupabaseClient } from "../repositories/supabaseClient";
import type { ImportPersistence } from "./importFile";

/** Build the live Supabase ImportPersistence scoped strictly to one user. */
export function createSupabaseImportPersistence(
  uploadedBy: string,
): ImportPersistence {
  const owner = requireOwnerKey(uploadedBy);
  const client = getSupabaseClient();
  return {
    cache: {
      get: (signature) => getCachedMapping(client, signature),
      set: (signature, mapping, model) =>
        saveCachedMapping(client, signature, mapping, model),
    },
    commit: (batch, rows) => {
      if (requireOwnerKey(batch.uploaded_by) !== owner) {
        throw new Error("Batch owner mismatch");
      }
      return commitImport(client, { ...batch, uploaded_by: owner }, rows);
    },
    getBatch: (batchId) => getBatchById(client, batchId, owner),
    getResults: (batchId) => getBatchResults(client, batchId, owner),
  };
}
