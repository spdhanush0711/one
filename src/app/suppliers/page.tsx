"use client";

import { useEffect, useState } from "react";
import { ClearTableDialog } from "../../components/ClearTableDialog";
import { DashboardFrame } from "../../components/DashboardFrame";

interface MetaColumn {
  readonly key: string;
  readonly required: boolean;
  readonly typeFormat: string;
}

interface MetaResponse {
  readonly columns: readonly MetaColumn[];
  readonly supplierCount: number;
}

interface SuppliersResponse {
  readonly rows: readonly Record<string, unknown>[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

const PAGE_SIZE = 50;

export default function SuppliersPage() {
  const [columns, setColumns] = useState<readonly MetaColumn[]>([]);
  const [data, setData] = useState<SuppliersResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [metaRes, supRes] = await Promise.all([
          fetch("/api/meta"),
          fetch(`/api/suppliers?page=${page}&pageSize=${PAGE_SIZE}`),
        ]);
        if (!active) return;

        if (!metaRes.ok || !supRes.ok) {
          const failed = !metaRes.ok ? metaRes : supRes;
          const body = (await failed.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          if (!active) return;
          setError(body?.error?.message ?? "Failed to load suppliers");
          return;
        }

        const meta = (await metaRes.json()) as MetaResponse;
        const suppliers = (await supRes.json()) as SuppliersResponse;
        if (!active) return;

        setColumns(meta.columns);
        setData(suppliers);
      } catch {
        if (active) setError("Network error while loading suppliers");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [page, reloadTick]);

  function changePage(nextPage: number) {
    setLoading(true);
    setError(null);
    setPage(nextPage);
  }

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <DashboardFrame supplierCount={data?.total ?? null}>
      <section className="card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <div>
            <h1 className="module-title">
              Stored suppliers{data ? ` (${data.total})` : ""}
            </h1>
          </div>
          <ClearTableDialog
            supplierCount={data?.total ?? null}
            onCleared={() => handleRetry()}
          />
        </div>

        {loading ? (
          <p role="status" style={{ margin: 0 }}>
            Loading suppliers...
          </p>
        ) : error ? (
          <div>
            <div role="alert" className="alert alert-error">
              {error}
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        ) : !data || data.rows.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>
            No suppliers in the table yet.
          </p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {columns.map((col) => (
                      <th key={col.key}>{col.key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={String(row.id)}>
                      {columns.map((col) => {
                        const val = row[col.key];
                        return (
                          <td key={col.key}>
                            {val === null || val === undefined || val === ""
                              ? "—"
                              : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.75rem",
                marginTop: "0.875rem",
              }}
            >
              <span style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
                Page {data.page} of {totalPages}
              </span>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={page <= 1}
                  onClick={() => changePage(Math.max(1, page - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={page >= totalPages}
                  onClick={() => changePage(Math.min(totalPages, page + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </DashboardFrame>
  );
}
