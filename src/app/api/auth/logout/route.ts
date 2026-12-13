import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  handleApiError,
  PRIVATE_NO_STORE_HEADERS,
} from "../../../../server/auth/guard";
import {
  logoutCookieOptions,
  SESSION_COOKIE_NAME,
} from "../../../../server/auth/session";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const response = new NextResponse(null, {
      status: 204,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      "",
      logoutCookieOptions(process.env.NODE_ENV === "production"),
    );
    return response;
  } catch (err) {
    return handleApiError(err, "POST /api/auth/logout");
  }
}
