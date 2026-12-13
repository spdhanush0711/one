import { z } from "zod";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  privateJson,
  requireSession,
} from "../../../server/auth/guard";
import { getSupabaseClient } from "../../../server/repositories/supabaseClient";
import {
  clearSuppliers,
  listSuppliers,
} from "../../../server/repositories/supplierRepo";

const ClearBodySchema = z.object({
  confirm: z.literal(true),
});

export async function GET(request: Request) {
  try {
    const session = await requireSession(request);
    const url = new URL(request.url);
    const page = Number(url.searchParams.get("page") ?? "1");
    const pageSize = Number(url.searchParams.get("pageSize") ?? "50");

    const result = await listSuppliers(
      getSupabaseClient(),
      page,
      pageSize,
      session.username,
    );
    return privateJson(result);
  } catch (err) {
    return handleApiError(err, "GET /api/suppliers");
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireSession(request);
    assertSameOrigin(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new HttpError(400, "INVALID_JSON", "Request body must be JSON");
    }

    const parsed = ClearBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "CONFIRMATION_REQUIRED",
        'Body must be { "confirm": true }',
      );
    }

    const deleted = await clearSuppliers(getSupabaseClient(), session.username);
    return privateJson({ deleted });
  } catch (err) {
    return handleApiError(err, "DELETE /api/suppliers");
  }
}
