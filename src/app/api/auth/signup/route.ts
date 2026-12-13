import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  createAuthenticatedResponse,
  getAuthProvider,
  handleApiError,
  HttpError,
  readJsonBody,
} from "../../../../server/auth/guard";

const SignupBodySchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const rawBody = await readJsonBody(request);
    const parsed = SignupBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Valid email and 8+ char password required",
      );
    }

    const auth = getAuthProvider();
    const result = await auth.signUp(
      parsed.data.email.toLowerCase(),
      parsed.data.password,
    );

    if (!result.requiresOtp) {
      return await createAuthenticatedResponse(result.email, {
        requiresOtp: false,
      });
    }

    return NextResponse.json(
      { email: result.email, requiresOtp: true },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err, "POST /api/auth/signup");
  }
}
