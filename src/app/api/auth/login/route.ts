import { z } from "zod";
import {
  assertSameOrigin,
  createAuthenticatedResponse,
  getAuthProvider,
  handleApiError,
  HttpError,
  readJsonBody,
} from "../../../../server/auth/guard";

const LoginBodySchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const rawBody = await readJsonBody(request);
    const parsed = LoginBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Email and password are required",
      );
    }

    const auth = getAuthProvider();
    const { email } = await auth.signInWithPassword(
      parsed.data.email.toLowerCase(),
      parsed.data.password,
    );

    return await createAuthenticatedResponse(email);
  } catch (err) {
    return handleApiError(err, "POST /api/auth/login");
  }
}
