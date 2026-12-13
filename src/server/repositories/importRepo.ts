import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOwnerKey } from "./owner";
import type {
  CachedMappingRow,
  CommitImportBatchInput,
  CommitImportRowInput,
  ImportBatchRow,
  ImportRowResultRow,
} from "./types";

const RESULT_PAGE_SIZE = 1000;

/** Execute the atomic commit_import RPC scoped to the normalized owner. */
export async function commitImport(
  client: SupabaseClient,
  batch: CommitImportBatchInput,
  rows: readonly CommitImportRowInput[],
): Promise<string> {
  const owner = requireOwnerKey(batch.uploaded_by);
  const { data, error } = await client.rpc("commit_import", {
    p_batch: { ...batch, uploaded_by: owner },
    p_rows: rows,
  });

  if (error || typeof data !== "string") {
    throw new Error(`commit_import RPC failed: ${error?.message ?? "no batch id"}`);
  }

  return data;
}

/** Fetch the most recently created import batch owned by this user, or null. */
export async function getLatestBatch(
  client: SupabaseClient,
  uploadedBy: string,
): Promise<ImportBatchRow | null> {
  const owner = requireOwnerKey(uploadedBy);
  const { data, error } = await client
    .from("import_batches")
    .select("*")
    .eq("uploaded_by", owner)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch latest batch: ${error.message}`);
  }

  return (data as ImportBatchRow | null) ?? null;
}

/** Fetch a single import batch by UUID if owned by this user, else null. */
export async function getBatchById(
  client: SupabaseClient,
  batchId: string,
  uploadedBy: string,
): Promise<ImportBatchRow | null> {
  const owner = requireOwnerKey(uploadedBy);
  const { data, error } = await client
    .from("import_batches")
    .select("*")
    .eq("id", batchId)
    .eq("uploaded_by", owner)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch batch ${batchId}: ${error.message}`);
  }

  return (data as ImportBatchRow | null) ?? null;
}

/**
 * Fetch every stored row result for a batch, paginating past Supabase's
 * 1,000-row default response cap using .range().
 * When uploadedBy is provided, verifies batch ownership before reading rows.
 */
export async function getBatchResults(
  client: SupabaseClient,
  batchId: string,
  uploadedBy?: string,
): Promise<ImportRowResultRow[]> {
  if (uploadedBy !== undefined) {
    const ownedBatch = await getBatchById(client, batchId, uploadedBy);
    if (!ownedBatch) {
      return [];
    }
  }
  const all: ImportRowResultRow[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from("import_row_results")
      .select("*")
      .eq("batch_id", batchId)
      .order("id", { ascending: true })
      .range(offset, offset + RESULT_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed to fetch batch results: ${error.message}`);
    }

    const chunk = (data ?? []) as ImportRowResultRow[];
    all.push(...chunk);
    if (chunk.length < RESULT_PAGE_SIZE) {
      break;
    }
    offset += RESULT_PAGE_SIZE;
  }

  return all;
}

/** Look up a previously validated LLM column mapping by header signature. */
export async function getCachedMapping(
  client: SupabaseClient,
  signature: string,
): Promise<CachedMappingRow | null> {
  const { data, error } = await client
    .from("llm_mapping_cache")
    .select("*")
    .eq("signature", signature)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read mapping cache: ${error.message}`);
  }

  return (data as CachedMappingRow | null) ?? null;
}

/** Persist a validated LLM column mapping in llm_mapping_cache. */
export async function saveCachedMapping(
  client: SupabaseClient,
  signature: string,
  mapping: Record<string, unknown>,
  model: string,
): Promise<void> {
  const { error } = await client
    .from("llm_mapping_cache")
    .upsert({ signature, mapping, model }, { onConflict: "signature" });

  if (error) {
    throw new Error(`Failed to write mapping cache: ${error.message}`);
  }
}
