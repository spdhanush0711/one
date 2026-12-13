import { z } from "zod";
import {
  handleApiError,
  HttpError,
  privateJson,
  requireSession,
} from "../../../../server/auth/guard";
import {
  getBatchById,
  getBatchResults,
} from "../../../../server/repositories/importRepo";
import { getSupabaseClient } from "../../../../server/repositories/supabaseClient";
import { buildImportReport } from "../../../../server/services/importReport";

const UuidSchema = z.string().uuid();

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
    return privateJson(buildImportReport(batch, results));
  } catch (err) {
    return handleApiError(err, "GET /api/imports/[id]");
  }
}
