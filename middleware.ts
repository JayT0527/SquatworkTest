import { ipAddress, next } from "@vercel/functions";
import { buildRateLimitResponse, rateLimit } from "./src/security/rateLimit.js";
import { withSecurityHeaders } from "./src/security/headers.js";

const IP_LIMIT = 120;
const USER_LIMIT = 300;
const WINDOW_MS = 60_000;
const SESSION_COOKIE = "sf_session";

export default function middleware(request: Request) {
  const ip = ipAddress(request) ?? "unknown";
  const sessionId = getOrCreateSessionId(request);
  const userKey = `session:${sessionId}`;

  // Apply layered quotas: a coarse IP floor plus a user/session bucket to reduce single-client bursts.
  const result = rateLimit([
    { key: `ip:${ip}`, limit: IP_LIMIT, windowMs: WINDOW_MS },
    { key: userKey, limit: USER_LIMIT, windowMs: WINDOW_MS },
  ]);

  if (!result.allowed) {
    return buildRateLimitResponse(result, request);
  }

  const response = next({ headers: withSecurityHeaders() });
  response.headers.set("X-RateLimit-Limit", String(Math.min(IP_LIMIT, USER_LIMIT)));
  response.headers.set("X-RateLimit-Remaining", String(Math.max(0, result.remaining)));
  response.headers.set("X-RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));

  if (!request.headers.get("Cookie")?.includes(`${SESSION_COOKIE}=`)) {
    response.headers.set(
      "Set-Cookie",
      `${SESSION_COOKIE}=${sessionId}; Path=/; Max-Age=1800; HttpOnly; Secure; SameSite=Lax`,
    );
  }

  return response;
}

export const config = {
  runtime: "edge",
};

const getOrCreateSessionId = (request: Request) => getCookie(request, SESSION_COOKIE) ?? crypto.randomUUID();

const getCookie = (request: Request, name: string) => {
  const cookies = request.headers.get("Cookie")?.split(";") ?? [];
  const prefix = `${name}=`;
  return cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(prefix))?.slice(prefix.length);
};
