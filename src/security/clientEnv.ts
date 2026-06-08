const SENSITIVE_CLIENT_ENV = /(api[_-]?key|secret|token|password|credential|private|auth)/i;

const VERCEL_PUBLIC_METADATA = new Set([
  "VITE_VERCEL_ENV",
  "VITE_VERCEL_TARGET_ENV",
  "VITE_VERCEL_URL",
  "VITE_VERCEL_GIT_PROVIDER",
  "VITE_VERCEL_GIT_REPO_SLUG",
  "VITE_VERCEL_GIT_REPO_OWNER",
  "VITE_VERCEL_GIT_REPO_ID",
  "VITE_VERCEL_GIT_COMMIT_REF",
  "VITE_VERCEL_GIT_COMMIT_SHA",
  "VITE_VERCEL_GIT_COMMIT_MESSAGE",
  "VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN",
  "VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME",
  "VITE_VERCEL_GIT_COMMIT_AUTHOR_EMAIL",
  "VITE_VERCEL_GIT_PREVIOUS_SHA",
  "VITE_VERCEL_GIT_PULL_REQUEST_ID",
]);

export const assertSafeClientEnv = (env: Record<string, unknown>) => {
  const exposedSecrets = Object.keys(env).filter(
    (key) => key.startsWith("VITE_") && !VERCEL_PUBLIC_METADATA.has(key) && SENSITIVE_CLIENT_ENV.test(key),
  );

  if (!exposedSecrets.length) {
    return;
  }

  // Vite exposes every VITE_* variable to browser bundles. Fail early instead of shipping a secret.
  throw new Error(
    `Sensitive client environment variable name detected: ${exposedSecrets.join(
      ", ",
    )}. Move server-only keys out of VITE_* variables and rotate any value that was exposed.`,
  );
};
