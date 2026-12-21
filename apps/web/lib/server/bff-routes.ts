import "server-only";
import { cookies } from "next/headers";
import {
  acceptInvitationRequestSchema,
  bootstrapSchema,
  createInvitationRequestSchema,
  createInvitationResponseSchema,
  createSpaceRequestSchema,
  googleExchangeRequestSchema,
  googleExchangeResponseSchema,
} from "@juntos/contracts";
import { backendFetch, getInternalProxyKey } from "./api-client";
import { clearCookie, cookieConfig, getClientId, opaqueTokenPattern, setSessionCookie, type CookieStore } from "./auth-cookies";
import { googleCallbackUrl } from "./google-origin";
import { createOAuthAttempt, validateOAuthCallback } from "./oauth-state";
import { assertSameOrigin, SameOriginError } from "./same-origin";

const privateHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
type Schema = { parse(value: unknown): unknown };
class RequestFailure extends Error {
  constructor(readonly status: number) { super("request_failed"); }
}

function failure(error: unknown, request?: Request, reason = "login", resume = false) {
  const status = error instanceof SameOriginError ? 403 : error instanceof RequestFailure ? error.status : 502;
  const accept = request?.headers.get("accept") ?? "";
  if (request && request.method === "GET" && accept.includes("text/html")) {
    const url = new URL("/entrar", request.url);
    url.searchParams.set("erro", reason);
    if (resume) url.searchParams.set("retomar", "1");
    return seeOther(url);
  }
  return Response.json({ error: "request_failed" }, { status, headers: privateHeaders });
}

function seeOther(url: string | URL) {
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: String(url) } });
}

function safeReturnPath(value: string | null): "/" | "/convite?retomar=1" {
  return value === "/convite?retomar=1" ? value : "/";
}

function sessionFrom(store: CookieStore) {
  const session = store.get(cookieConfig("session").name)?.value;
  if (!session || !opaqueTokenPattern.test(session)) throw new RequestFailure(401);
  return session;
}

async function parseBody(request: Request, schema: Schema) {
  try {
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new Error("Expected JSON");
    return schema.parse(await request.json());
  } catch {
    throw new RequestFailure(400);
  }
}

async function proxy(path: string, session: string, method: string, body: unknown, schema: Schema) {
  const response = await backendFetch(path, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }, session);
  if (!response.ok) throw new RequestFailure(response.status >= 400 && response.status < 500 ? response.status : 502);
  return Response.json(schema.parse(await response.json()), { headers: privateHeaders });
}

export async function startGoogle(request: Request) {
  const current = new URL(request.url);
  const returnTo = safeReturnPath(current.searchParams.get("returnTo"));
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const redirect = googleCallbackUrl();
    if (!clientId || !redirect || !process.env.API_BASE_URL?.trim()) throw new RequestFailure(503);
    let key: string;
    try { key = getInternalProxyKey(); } catch { throw new RequestFailure(503); }
    // Create the host-only OAuth cookie on the host that will receive the callback.
    // Next.js normalizes loopback IPs to localhost in request.url.
    const host = request.headers.get("host")?.toLowerCase() ?? current.host;
    if (redirect.host !== host || redirect.protocol !== current.protocol) {
      const start = new URL("/api/auth/google/start", redirect);
      if (returnTo !== "/") start.searchParams.set("returnTo", returnTo);
      return seeOther(start);
    }
    const store = await cookies();
    const attempt = createOAuthAttempt(store, key, Date.now(), returnTo);
    getClientId(store);
    const destination = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    destination.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect.href,
      response_type: "code",
      scope: "openid email profile",
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge: attempt.codeChallenge,
      code_challenge_method: "S256",
    }).toString();
    return seeOther(destination);
  } catch (error) { return failure(error, request, "indisponivel", returnTo !== "/"); }
}

export async function googleCallback(request: Request) {
  const store = await cookies();
  let reason = "tentativa";
  let resume = false;
  try {
    const query = new URL(request.url).searchParams;
    let attempt;
    try {
      attempt = validateOAuthCallback(store, query.get("state"), getInternalProxyKey());
      if (query.getAll("state").length !== 1) throw new Error("Invalid state");
      resume = attempt.returnTo !== "/";
      if (query.get("error") === "access_denied") reason = "cancelado";
      if (query.has("error") || query.getAll("code").length !== 1) throw new Error("Invalid callback");
    } catch { throw new RequestFailure(400); }
    const parsed = googleExchangeRequestSchema.safeParse({ code: query.get("code"), nonce: attempt.nonce, codeVerifier: attempt.codeVerifier });
    if (!parsed.success) throw new RequestFailure(400);
    reason = "indisponivel";
    const response = await backendFetch("/internal/auth/google/exchange", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data),
    });
    if (response.status === 400) reason = "login";
    // Across instances, Google atomically consumes the authorization code with PKCE.
    // Clearing the authenticated cookie consumes this browser's local attempt.
    if (!response.ok) throw new RequestFailure(response.status >= 400 && response.status < 500 ? 400 : 502);
    const payload = googleExchangeResponseSchema.parse(await response.json());
    setSessionCookie(store, payload.sessionToken);
    return seeOther(new URL(attempt.returnTo, googleCallbackUrl() ?? request.url));
  } catch (error) { return failure(error, request, reason, resume); }
}

export async function getBootstrap() {
  try {
    return await proxy("/internal/bootstrap", sessionFrom(await cookies()), "GET", undefined, bootstrapSchema);
  } catch (error) { return failure(error); }
}

function mutation(path: string, requestSchema?: Schema, responseSchema: Schema = bootstrapSchema) {
  return async (request: Request) => {
    try {
      assertSameOrigin(request);
      const session = sessionFrom(await cookies());
      const body = requestSchema ? await parseBody(request, requestSchema) : undefined;
      return await proxy(path, session, "POST", body, responseSchema);
    } catch (error) { return failure(error); }
  };
}

export const createSpace = mutation("/internal/spaces", createSpaceRequestSchema);
export const leaveSpace = mutation("/internal/spaces/leave");
export const createInvitation = mutation("/internal/invitations", createInvitationRequestSchema, createInvitationResponseSchema);

export async function preserveInvitation(request: Request) {
  try {
    assertSameOrigin(request);
    const parsed = await parseBody(request, acceptInvitationRequestSchema) as { token: string };
    if (!opaqueTokenPattern.test(parsed.token)) throw new RequestFailure(400);
    (await cookies()).set({ ...cookieConfig("invitation"), value: parsed.token });
    return new Response(null, { status: 204, headers: privateHeaders });
  } catch (error) { return failure(error); }
}

export async function acceptInvitation(request: Request) {
  try {
    assertSameOrigin(request);
    const store = await cookies();
    const session = sessionFrom(store);
    const token = store.get(cookieConfig("invitation").name)?.value;
    if (!token || !opaqueTokenPattern.test(token)) throw new RequestFailure(400);
    clearCookie(store, "invitation");
    return await proxy("/internal/invitations/accept", session, "POST", { token }, bootstrapSchema);
  } catch (error) { return failure(error); }
}

export async function logout(request: Request) {
  try { assertSameOrigin(request); } catch (error) { return failure(error); }
  const store = await cookies();
  let result: Response;
  try {
    const session = store.get(cookieConfig("session").name)?.value;
    if (session && opaqueTokenPattern.test(session)) {
      const response = await backendFetch("/internal/auth/logout", { method: "POST" }, session);
      if (!response.ok && response.status !== 401) throw new RequestFailure(502);
    }
    result = new Response(null, { status: 204, headers: privateHeaders });
  } catch (error) { result = failure(error); }
  finally {
    for (const kind of ["session", "oauth", "invitation", "client"] as const) clearCookie(store, kind);
  }
  result.headers.set("Clear-Site-Data", '"cache", "cookies", "storage"');
  return result;
}

const householdOps: Record<string, string> = {
  "meals.list": "/internal/meals/list",
  "meals.save": "/internal/meals/save",
  "meals.clear": "/internal/meals/clear",
  "shopping.list": "/internal/shopping/list",
  "shopping.add": "/internal/shopping/add",
  "shopping.update": "/internal/shopping/update",
  "shopping.toggle": "/internal/shopping/toggle",
  "shopping.reset": "/internal/shopping/reset",
  "shopping.remove": "/internal/shopping/remove",
  "shopping.fromRecipe": "/internal/shopping/from-recipe",
  "recipes.suggest": "/internal/recipes/suggest",
  "recipes.ai": "/internal/recipes/ai",
  "recipes.catalog": "/internal/recipes/catalog",
  "agenda.list": "/internal/agenda/list",
  "agenda.create": "/internal/agenda/create",
  "agenda.update": "/internal/agenda/update",
  "agenda.delete": "/internal/agenda/delete",
  "prefs.get": "/internal/prefs/get",
  "prefs.save": "/internal/prefs/save",
  "assistant.run": "/internal/assistant/run",
};

export async function householdProxy(request: Request) {
  try {
    assertSameOrigin(request);
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      throw new RequestFailure(415);
    }
    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > 24 * 1024) throw new RequestFailure(413);
    const session = sessionFrom(await cookies());
    const payload = (await request.json()) as { op?: string } & Record<string, unknown>;
    const path = householdOps[typeof payload.op === "string" ? payload.op : ""];
    if (!path) throw new RequestFailure(400);
    const body = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "op"));
    const response = await backendFetch(
      path,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      session,
    );
    if (!response.ok) throw new RequestFailure(response.status >= 400 && response.status < 500 ? response.status : 502);
    return new Response(await response.text(), {
      status: 200,
      headers: { ...privateHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return failure(error);
  }
}
