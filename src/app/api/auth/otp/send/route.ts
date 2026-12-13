import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  getAuthProvider,
  handleApiError,
  HttpError,
  readJsonBody,
} from "../../../../../server/auth/guard";

const SendOtpSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  mode: z.enum(["login", "signup"]).default("login"),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const rawBody = await readJsonBody(request);
    const parsed = SendOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Valid email address is required",
      );
    }

    const email = parsed.data.email.toLowerCase();
    const auth = getAuthProvider();
    await auth.sendOtp(email, parsed.data.mode);

    return NextResponse.json({ sent: true, email }, { status: 200 });
  } catch (err) {
    return handleApiError(err, "POST /api/auth/otp/send");
  }
}
