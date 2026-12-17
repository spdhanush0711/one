"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ImportReport } from "../server/services/importReport";

export interface MetaLimits {
  readonly maxFileBytes: number;
  readonly maxRows: number;
  readonly acceptedExtensions: readonly string[];
}

export function UploadForm({
  limits,
  onSuccess,
  headerAction,
  resetKey = 0,
}: {
  limits: MetaLimits;
  onSuccess: (report: ImportReport) => void;
  headerAction?: ReactNode;
  resetKey?: number;
}) {
  const maxMb = (limits.maxFileBytes / (1024 * 1024)).toFixed(0);

  return (
    <section className="card" aria-labelledby="upload-heading">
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
          <h1 id="upload-heading" className="module-title">
            Upload supplier workbook
          </h1>
          <p className="module-sub">
            <span className="meta-pill">
              {limits.acceptedExtensions.join(", ")}
            </span>{" "}
            up to {maxMb} MB · {limits.maxRows.toLocaleString("en-US")} rows max
          </p>
        </div>
        {headerAction}
      </div>

      <UploadFormBody key={resetKey} limits={limits} onSuccess={onSuccess} />
    </section>
  );
}

function UploadFormBody({
  limits,
  onSuccess,
}: {
  limits: MetaLimits;
  onSuccess: (report: ImportReport) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function validateFile(file: File): string | null {
    const extOk = limits.acceptedExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext.toLowerCase()),
    );
    if (!extOk) {
      return `Please save the file as ${limits.acceptedExtensions.join(", ")}`;
    }
    if (file.size === 0) {
      return "Selected file is empty";
    }
    if (file.size > limits.maxFileBytes) {
      const maxMb = (limits.maxFileBytes / (1024 * 1024)).toFixed(0);
      return `File exceeds the ${maxMb} MB size limit`;
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!selectedFile) {
      setError("Choose an .xlsx file first");
      return;
    }

    const clientError = validateFile(selectedFile);
    if (clientError) {
      setError(clientError);
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/imports", {
        method: "POST",
        body: formData,
      });

      const body = (await res.json().catch(() => null)) as
        | ImportReport
        | { error?: { message?: string } }
        | null;

      if (!res.ok) {
        const msg =
          body && "error" in body
            ? body.error?.message
            : "Import failed";
        setError(msg ?? "Import failed");
        return;
      }

      if (body && "batch" in body) {
        onSuccess(body);
        setSelectedFile(null);
        if (inputRef.current) inputRef.current.value = "";
      }
    } catch {
      setError("Network error while uploading file");
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <div
          className={`upload-dropzone${uploading ? " upload-dropzone-active" : ""}`}
        >
          <input
            ref={inputRef}
            type="file"
            aria-label="Choose Excel workbook"
            accept={limits.acceptedExtensions.join(",")}
            disabled={uploading}
            onChange={(e) => {
              setError(null);
              const file = e.target.files?.[0] ?? null;
              setSelectedFile(file);
            }}
          />
          {selectedFile ? (
            <div className="upload-file-meta">
              {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
            </div>
          ) : null}
        </div>

        <button type="submit" className="btn btn-primary" disabled={uploading}>
          {uploading ? "Importing..." : "Upload file"}
        </button>
      </form>

      {error ? (
        <div role="alert" className="alert alert-error">
          {error}
        </div>
      ) : null}
    </>
  );
}
