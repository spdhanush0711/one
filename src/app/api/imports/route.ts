import { getEnv } from "../../../config/env";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  privateJson,
  requireSession,
} from "../../../server/auth/guard";
import { ExcelReadError, MAX_FILE_BYTES } from "../../../server/excel/read";
import { geminiClient } from "../../../server/llm/client";
import { importSupplierWorkbook } from "../../../server/services/importFile";
import { createSupabaseImportPersistence } from "../../../server/services/supabaseImportPersistence";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const session = await requireSession(request);
    assertSameOrigin(request);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new HttpError(400, "INVALID_FORM_DATA", "Expected multipart form data");
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new HttpError(400, "FILE_REQUIRED", 'Missing uploaded "file" field');
    }

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      throw new HttpError(
        415,
        "INVALID_EXTENSION",
        "Please save the file as .xlsx",
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      throw new HttpError(
        413,
        "FILE_TOO_LARGE",
        "File exceeds the 4 MB size limit",
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const env = getEnv();

    try {
      const report = await importSupplierWorkbook({
        buffer,
        fileName: file.name,
        uploadedBy: session.username,
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        llmClient: geminiClient,
        persistence: createSupabaseImportPersistence(session.username),
      });
      return privateJson(report, 201);
    } catch (err) {
      if (err instanceof ExcelReadError) {
        throw new HttpError(err.httpStatus, err.code, err.message);
      }
      throw err;
    }
  } catch (err) {
    return handleApiError(err, "POST /api/imports");
  }
}
