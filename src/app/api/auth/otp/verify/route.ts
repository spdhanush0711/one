import { z } from "zod";
import {
  assertSameOrigin,
  createAuthenticatedResponse,
  getAuthProvider,
  handleApiError,
  HttpError,
  readJsonBody,
} from "../../../../../server/auth/guard";

const VerifyOtpSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  token: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/, "Enter the 6-digit verification code"),
  mode: z.enum(["login", "signup"]).default("login"),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const rawBody = await readJsonBody(request);
    const parsed = VerifyOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Valid email and OTP code required",
      );
    }

    const auth = getAuthProvider();
    const { email } = await auth.verifyOtp(
      parsed.data.email.toLowerCase(),
      parsed.data.token,
      parsed.data.mode,
    );

    return await createAuthenticatedResponse(email);
  } catch (err) {
    return handleApiError(err, "POST /api/auth/otp/verify");
  }
}
