import {
  ALLOWED_STATES,
  TEMPLATE_COLUMNS,
  TEMPLATE_VERSION,
} from "../../../config/template";
import {
  handleApiError,
  privateJson,
  requireSession,
} from "../../../server/auth/guard";
import { getSupabaseClient } from "../../../server/repositories/supabaseClient";
import { countSuppliers } from "../../../server/repositories/supplierRepo";

export async function GET(request: Request) {
  try {
    const session = await requireSession(request);
    const supplierCount = await countSuppliers(
      getSupabaseClient(),
      session.username,
    );
    return privateJson({
      templateVersion: TEMPLATE_VERSION,
      columns: TEMPLATE_COLUMNS.map((col) => ({
        key: col.key,
        required: col.required,
        typeFormat: col.typeFormat,
      })),
      allowedStates: ALLOWED_STATES,
      limits: {
        maxFileBytes: 4 * 1024 * 1024,
        maxRows: 5000,
        acceptedExtensions: [".xlsx"],
      },
      supplierCount,
    });
  } catch (err) {
    return handleApiError(err, "GET /api/meta");
  }
}
