import { createHash, timingSafeEqual } from "node:crypto";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time credential verification using SHA-256 digests so comparison
 * duration never leaks username or password length.
 */
export function verifyCredentials(
  username: string,
  password: string,
  expectedUsername: string,
  expectedPassword: string,
): boolean {
  const userMatch = timingSafeEqual(
    sha256Digest(username),
    sha256Digest(expectedUsername),
  );
  const passMatch = timingSafeEqual(
    sha256Digest(password),
    sha256Digest(expectedPassword),
  );
  return userMatch && passMatch;
}
