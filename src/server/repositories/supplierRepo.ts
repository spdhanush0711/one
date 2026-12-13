import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOwnerKey } from "./owner";
import type { SupplierRow } from "./types";

export interface SupplierPage {
  readonly rows: SupplierRow[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

/** Clamp pagination inputs to safe server bounds (1 <= pageSize <= 100). */
export function normalizePagination(
  page: number,
  pageSize: number,
): { page: number; pageSize: number; from: number; to: number } {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  const safeSize =
    Number.isFinite(pageSize) && pageSize >= 1
      ? Math.min(100, Math.floor(pageSize))
      : 50;
  const from = (safePage - 1) * safeSize;
  const to = from + safeSize - 1;
  return { page: safePage, pageSize: safeSize, from, to };
}

/** Read a paged slice of suppliers owned by this user, ordered newest-first. */
export async function listSuppliers(
  client: SupabaseClient,
  page: number,
  pageSize: number,
  uploadedBy: string,
): Promise<SupplierPage> {
  const owner = requireOwnerKey(uploadedBy);
  const bounds = normalizePagination(page, pageSize);
  const { data, count, error } = await client
    .from("suppliers")
    .select("*", { count: "exact" })
    .eq("uploaded_by", owner)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(bounds.from, bounds.to);

  if (error) {
    throw new Error(`Failed to list suppliers: ${error.message}`);
  }

  return {
    rows: (data ?? []) as SupplierRow[],
    total: count ?? 0,
    page: bounds.page,
    pageSize: bounds.pageSize,
  };
}

/** Count rows currently stored in the suppliers table for this user only. */
export async function countSuppliers(
  client: SupabaseClient,
  uploadedBy: string,
): Promise<number> {
  const owner = requireOwnerKey(uploadedBy);
  const { count, error } = await client
    .from("suppliers")
    .select("id", { count: "exact", head: true })
    .eq("uploaded_by", owner);

  if (error) {
    throw new Error(`Failed to count suppliers: ${error.message}`);
  }

  return count ?? 0;
}

/**
 * Delete only this user's rows from suppliers while preserving import_batches,
 * import_row_results history, and other users' suppliers.
 */
export async function clearSuppliers(
  client: SupabaseClient,
  uploadedBy: string,
): Promise<number> {
  const owner = requireOwnerKey(uploadedBy);
  const { count, error } = await client
    .from("suppliers")
    .delete({ count: "exact" })
    .eq("uploaded_by", owner);

  if (error) {
    throw new Error(`Failed to clear suppliers: ${error.message}`);
  }

  return count ?? 0;
}
