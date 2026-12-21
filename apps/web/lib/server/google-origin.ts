import "server-only";

export function googleCallbackUrl() {
  const value = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:" && process.env.NODE_ENV !== "production")) return null;
  if (value !== url.origin + "/api/auth/google/callback") return null;
  return url;
}
