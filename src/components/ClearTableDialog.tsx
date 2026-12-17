"use client";

import { useState } from "react";

export function ClearTableDialog({
  supplierCount,
  onCleared,
  allowWhenEmpty = false,
  onNotice,
}: {
  supplierCount: number | null;
  onCleared: (deletedCount: number) => void;
  allowWhenEmpty?: boolean;
  onNotice?: (message: string | null) => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleConfirmClear() {
    setError(null);
    setNotice(null);
    onNotice?.(null);
    setClearing(true);
    try {
      const res = await fetch("/api/suppliers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });

      const body = (await res.json().catch(() => null)) as
        | { deleted?: number; error?: { message?: string } }
        | null;

      if (!res.ok) {
        setError(body?.error?.message ?? "Failed to clear suppliers table");
        return;
      }

      const deleted = body?.deleted ?? 0;
      const msg = `Cleared ${deleted} supplier record(s) from the table.`;
      setConfirmOpen(false);
      if (onNotice) {
        onNotice(msg);
      } else {
        setNotice(msg);
      }
      onCleared(deleted);
    } catch {
      setError("Network error while clearing suppliers table");
    } finally {
      setClearing(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "0.5rem", maxWidth: "100%" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.5rem",
          alignItems: "center",
        }}
      >
        <button
          type="button"
          className="btn btn-secondary"
          disabled={
            clearing || confirmOpen || (!allowWhenEmpty && supplierCount === 0)
          }
          onClick={() => {
            setError(null);
            setNotice(null);
            setConfirmOpen(true);
          }}
        >
          Clear table
        </button>
      </div>

      {confirmOpen ? (
        <div
          role="dialog"
          aria-label="Confirm clearing suppliers table"
          className="alert alert-warn"
          style={{ margin: 0 }}
        >
          <p style={{ margin: "0 0 0.5rem" }}>
            {supplierCount === 0 && allowWhenEmpty
              ? "Clear the current processed result so you can upload a new file?"
              : "Remove all suppliers from the table and clear the current view? Past import reports remain in history."}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <button
              type="button"
              className="btn btn-danger"
              disabled={clearing}
              onClick={() => void handleConfirmClear()}
            >
              {clearing ? "Clearing..." : "Confirm clear"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={clearing}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="alert alert-error" style={{ margin: 0 }}>
          {error}
        </div>
      ) : null}

      {notice ? (
        <div role="status" className="alert alert-info" style={{ margin: 0 }}>
          {notice}
        </div>
      ) : null}
    </div>
  );
}
