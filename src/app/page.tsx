"use client";

import { useEffect, useState } from "react";
import { ClearTableDialog } from "../components/ClearTableDialog";
import { DashboardFrame } from "../components/DashboardFrame";
import { ResultsTable } from "../components/ResultsTable";
import { SummaryBar } from "../components/SummaryBar";
import { UploadForm, type MetaLimits } from "../components/UploadForm";
import type { ImportReport } from "../server/services/importReport";

interface MetaResponse {
  readonly limits: MetaLimits;
  readonly supplierCount: number;
}

type LatestResponse = ImportReport | { readonly batch: null };

export default function HomePage() {
  const [limits, setLimits] = useState<MetaLimits | null>(null);
  const [supplierCount, setSupplierCount] = useState<number | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [uploadKey, setUploadKey] = useState(0);
  const [clearNotice, setClearNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [metaRes, latestRes] = await Promise.all([
          fetch("/api/meta"),
          fetch("/api/imports/latest"),
        ]);
        if (!active) return;

        if (!metaRes.ok || !latestRes.ok) {
          const failed = !metaRes.ok ? metaRes : latestRes;
          const body = (await failed.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          if (!active) return;
          setError(body?.error?.message ?? "Failed to load import state");
          return;
        }

        const metaData = (await metaRes.json()) as MetaResponse;
        const latestData = (await latestRes.json()) as LatestResponse;
        if (!active) return;

        setLimits(metaData.limits);
        setSupplierCount(metaData.supplierCount);
        setReport("summary" in latestData ? latestData : null);
      } catch {
        if (active) setError("Network error while loading application data");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  async function refreshSupplierCount() {
    const res = await fetch("/api/meta").catch(() => null);
    if (res?.ok) {
      const data = (await res.json()) as MetaResponse;
      setSupplierCount(data.supplierCount);
    }
  }

  return (
    <DashboardFrame supplierCount={supplierCount}>
      {loading ? (
        <section className="card" role="status">
          Loading import workspace...
        </section>
      ) : error ? (
        <section className="card" role="alert">
          <div className="alert alert-error" style={{ marginTop: 0 }}>
            {error}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleRetry}
          >
            Retry
          </button>
        </section>
      ) : (
        <div className="dash-stack">
          {limits ? (
            <UploadForm
              resetKey={uploadKey}
              limits={limits}
              onSuccess={(nextReport) => {
                setClearNotice(null);
                setReport(nextReport);
                void refreshSupplierCount();
              }}
              headerAction={
                <ClearTableDialog
                  supplierCount={supplierCount}
                  allowWhenEmpty={report !== null}
                  onNotice={setClearNotice}
                  onCleared={() => {
                    setReport(null);
                    setUploadKey((n) => n + 1);
                    void refreshSupplierCount();
                  }}
                />
              }
            />
          ) : null}

          {clearNotice ? (
            <div role="status" className="alert alert-info" style={{ margin: 0 }}>
              {clearNotice}
            </div>
          ) : null}

          {report ? (
            <>
              <SummaryBar report={report} supplierCount={supplierCount} />
              <ResultsTable
                rows={report.rows}
                headerAction={
                  <ClearTableDialog
                    supplierCount={supplierCount}
                    allowWhenEmpty
                    onNotice={setClearNotice}
                    onCleared={() => {
                      setReport(null);
                      setUploadKey((n) => n + 1);
                      void refreshSupplierCount();
                    }}
                  />
                }
              />
            </>
          ) : (
            <section className="card">
              <h2 className="module-title">Ready for import</h2>
              <p
                style={{
                  margin: "0.375rem 0 0",
                  color: "var(--muted)",
                  fontSize: "0.9rem",
                }}
              >
                Choose an .xlsx workbook above and click Upload file to
                validate and load suppliers.
              </p>
            </section>
          )}
        </div>
      )}
    </DashboardFrame>
  );
}
