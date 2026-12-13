import {
  handleApiError,
  privateJson,
  requireSession,
} from "../../../../server/auth/guard";
import {
  getBatchResults,
  getLatestBatch,
} from "../../../../server/repositories/importRepo";
import { getSupabaseClient } from "../../../../server/repositories/supabaseClient";
import { buildImportReport } from "../../../../server/services/importReport";

export async function GET(request: Request) {
  try {
    const session = await requireSession(request);
    const client = getSupabaseClient();
    const batch = await getLatestBatch(client, session.username);
    if (!batch) {
      return privateJson({ batch: null });
    }
    const results = await getBatchResults(client, batch.id, session.username);
    return privateJson(buildImportReport(batch, results));
  } catch (err) {
    return handleApiError(err, "GET /api/imports/latest");
  }
}
