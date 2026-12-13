import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  HttpError,
  PRIVATE_NO_STORE_HEADERS,
  requireSession,
} from "../../../../../server/auth/guard";
import { exportImportReportXlsx } from "../../../../../server/excel/export";
import {
  getBatchById,
  getBatchResults,
} from "../../../../../server/repositories/importRepo";
import { getSupabaseClient } from "../../../../../server/repositories/supabaseClient";

const UuidSchema = z.string().uuid();

function safeDownloadName(fileName: string): string {
  const base = fileName.replace(/\.xlsx$/i, "").replace(/[^a-zA-Z0-9._-]+/g, "_");
  return `${base || "import"}-results.xlsx`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession(request);
    const { id } = await context.params;
    if (!UuidSchema.safeParse(id).success) {
      throw new HttpError(404, "BATCH_NOT_FOUND", "Import batch not found");
    }

    const client = getSupabaseClient();
    const batch = await getBatchById(client, id, session.username);
    if (!batch) {
      throw new HttpError(404, "BATCH_NOT_FOUND", "Import batch not found");
    }

    const results = await getBatchResults(client, batch.id, session.username);
    const buffer = exportImportReportXlsx(batch, results);
    const downloadName = safeDownloadName(batch.file_name);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        ...PRIVATE_NO_STORE_HEADERS,
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${downloadName}"`,
      },
    });
  } catch (err) {
    return handleApiError(err, "GET /api/imports/[id]/export");
  }
}
