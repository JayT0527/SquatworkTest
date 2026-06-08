import { withSecurityHeaders } from "./headers";

type RateLimitRule = {
  key: string;
  limit: number;
  windowMs: number;
};

type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
};

const buckets = new Map<string, number[]>();

// Sliding-window limiter used by Vercel Routing Middleware and future API handlers.
// For multi-region hard guarantees, back this map with shared storage such as Vercel KV/Redis.
export const rateLimit = (rules: RateLimitRule[]): RateLimitResult => {
  const now = Date.now();
  const results = rules.map((rule) => checkRule(rule, now));
  return results.find((result) => !result.allowed) ?? results.sort((a, b) => a.remaining - b.remaining)[0];
};

export const buildRateLimitResponse = (result: RateLimitResult, request: Request) => {
  const headers = withSecurityHeaders(
    new Headers({
      "Content-Type": wantsHtml(request) ? "text/html; charset=utf-8" : "application/json; charset=utf-8",
      "Retry-After": String(result.retryAfterSeconds),
      "X-RateLimit-Limit": String(result.limit),
      "X-RateLimit-Remaining": String(Math.max(0, result.remaining)),
      "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
    }),
  );

  if (wantsHtml(request)) {
    return new Response("<h1>Too many requests</h1><p>Please wait a moment and try again.</p>", {
      status: 429,
      headers,
    });
  }

  return new Response(
    JSON.stringify({
      error: "rate_limited",
      message: "Too many requests. Please wait a moment and try again.",
      retryAfterSeconds: result.retryAfterSeconds,
    }),
    { status: 429, headers },
  );
};

const checkRule = (rule: RateLimitRule, now: number): RateLimitResult => {
  const since = now - rule.windowMs;
  const hits = (buckets.get(rule.key) ?? []).filter((timestamp) => timestamp > since);
  const resetAt = hits[0] ? hits[0] + rule.windowMs : now + rule.windowMs;

  if (hits.length >= rule.limit) {
    buckets.set(rule.key, hits);
    return {
      allowed: false,
      limit: rule.limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      resetAt,
    };
  }

  hits.push(now);
  buckets.set(rule.key, hits);
  return {
    allowed: true,
    limit: rule.limit,
    remaining: rule.limit - hits.length,
    retryAfterSeconds: 0,
    resetAt,
  };
};

const wantsHtml = (request: Request) => request.headers.get("Accept")?.includes("text/html") ?? false;
