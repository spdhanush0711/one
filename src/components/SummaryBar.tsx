"use client";

import type { ImportReport } from "../server/services/importReport";
import { ClearTableDialog } from "./ClearTableDialog";

function pct(count: number, total: number): string {
  if (total <= 0 || count <= 0) return "0%";
  return `${((count / total) * 100).toFixed(1)}%`;
}

export function SummaryBar({
  report,
  supplierCount,
  onCleared,
}: {
  report: ImportReport;
  supplierCount: number | null;
  onCleared: () => void;
}) {
  const { batch, summary, ignoredSheets } = report;

  return (
    <section className="card" aria-labelledby="summary-heading">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "0.75rem",
        }}
      >
        <div>
          <h2 id="summary-heading" className="module-title">
            {batch.fileName}
          </h2>
          <p className="module-sub">
            IST {batch.uploadDateIst} ·{" "}
            <span className="meta-pill">{batch.mappingSource}</span>
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <a
            href={`/api/imports/${batch.id}/export`}
            className="btn btn-primary"
            style={{ textDecoration: "none" }}
          >
            Download results
          </a>
        </div>
      </div>

      <div style={{ marginTop: "0.75rem" }}>
        <ClearTableDialog
          supplierCount={supplierCount}
          onCleared={onCleared}
        />
      </div>

      {batch.fallbackNotice ? (
        <div role="status" className="alert alert-warn">
          {batch.fallbackNotice}
        </div>
      ) : null}

      {supplierCount === 0 && summary.imported > 0 ? (
        <div role="status" className="alert alert-info">
          Note: The suppliers table is currently empty. This historical report
          describes what happened during that import.
        </div>
      ) : null}

      {ignoredSheets && ignoredSheets.length > 0 ? (
        <div className="alert alert-info">
          Ignored sheets:{" "}
          {ignoredSheets.map((s) => `${s.name} (${s.reason})`).join(", ")}
        </div>
      ) : null}

      <div className="summary-grid">
        <div className="stat-box">
          <div className="stat-label">Imported</div>
          <div className="stat-value">{summary.imported}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Not imported</div>
          <div className="stat-value">{summary.notImported}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Skipped</div>
          <div className="stat-value">{summary.skipped}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Total rows</div>
          <div className="stat-value">{summary.totalRows}</div>
        </div>
      </div>

      {summary.totalRows > 0 ? (
        <div className="ratio-bar" aria-hidden="true">
          <div
            className="ratio-seg-ok"
            style={{ width: pct(summary.imported, summary.totalRows) }}
          />
          <div
            className="ratio-seg-err"
            style={{ width: pct(summary.notImported, summary.totalRows) }}
          />
          <div
            className="ratio-seg-skip"
            style={{ width: pct(summary.skipped, summary.totalRows) }}
          />
        </div>
      ) : null}
    </section>
  );
}
