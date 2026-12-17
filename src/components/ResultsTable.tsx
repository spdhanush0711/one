"use client";

import { useState, type ReactNode } from "react";
import type { RowStatus } from "../server/repositories/types";
import type { ImportReportRow } from "../server/services/importReport";

type FilterValue = "all" | RowStatus;

const STATUS_LABEL: Record<RowStatus, string> = {
  imported: "Imported",
  not_imported: "Not imported",
  skipped: "Skipped",
};

export function ResultsTable({
  rows,
  headerAction,
}: {
  rows: readonly ImportReportRow[];
  headerAction?: ReactNode;
}) {
  const [filter, setFilter] = useState<FilterValue>("all");

  const visibleRows =
    filter === "all" ? rows : rows.filter((r) => r.status === filter);

  const filters: Array<{ value: FilterValue; label: string }> = [
    { value: "all", label: `All (${rows.length})` },
    {
      value: "imported",
      label: `Imported (${rows.filter((r) => r.status === "imported").length})`,
    },
    {
      value: "not_imported",
      label: `Not imported (${rows.filter((r) => r.status === "not_imported").length})`,
    },
    {
      value: "skipped",
      label: `Skipped (${rows.filter((r) => r.status === "skipped").length})`,
    },
  ];

  return (
    <section className="card" aria-labelledby="results-heading">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "0.75rem",
          marginBottom: "0.875rem",
        }}
      >
        <h2 id="results-heading" className="module-title">
          Row results
        </h2>
        {headerAction}
      </div>

      <div className="filter-row" role="group" aria-label="Filter by status">
        {filters.map((f) => (
          <button
            key={f.value}
            type="button"
            className={
              filter === f.value ? "btn btn-primary" : "btn btn-secondary"
            }
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visibleRows.length === 0 ? (
        <p style={{ color: "var(--muted)", margin: 0 }}>
          No rows match this filter.
        </p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sheet</th>
                <th>Row #</th>
                <th>Status</th>
                <th>Reasons</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={`${row.sheet}:${row.rowNumber}`}>
                  <td>{row.sheet}</td>
                  <td>
                    <span className="row-num-pill">{row.rowNumber}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${row.status}`}>
                      {STATUS_LABEL[row.status]}
                    </span>
                  </td>
                  <td>
                    {row.reasons.length === 0 ? (
                      "—"
                    ) : (
                      <ul className="list-clean">
                        {row.reasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td>
                    {row.notes.length === 0 ? (
                      "—"
                    ) : (
                      <ul className="list-clean">
                        {row.notes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
