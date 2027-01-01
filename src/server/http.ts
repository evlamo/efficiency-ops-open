/* Two kinds of request: the files of the app, and POST /api/<module>/<operation>. */
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import type { Engine } from "../core/engine.ts";
import { Refusal, type RefusalKind, refuse } from "../core/refusal.ts";
import type { Account, Caller } from "./account.ts";
import type { Config } from "./config.ts";
import { isDiskFull } from "./disk.ts";
import { type AppFile, brandPage } from "./files.ts";
import { type Logins, SESSION_LIMIT } from "./logins.ts";

const STATUS: Readonly<Record<RefusalKind, number>> = {
  invalid: 400,
  signedOut: 401,
  forbidden: 403,
  missing: 404,
  conflict: 409,
  tooMany: 429,
  full: 507,
};

/** Room for a company with three pictures. People who are not signed in never need that much. */
const LARGEST_BODY = 2_000_000;
const LARGEST_ACCOUNT_BODY = 16_000;

/** On what an open page reads each minute without anyone asking. See src/web/server/client.ts. */
const BY_ITSELF = "x-background";

const DISK_FULL =
  "The disk of the server is full, so nothing was saved. Make room on it, then try again.";

const SAFETY = {
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; " +
    "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
};

export interface HandlerOptions {
  engine: Engine;
  account: Account;
  logins: Logins;
  files: ReadonlyMap<string, AppFile>;
  config: Config;
}

export function createHandler(options: HandlerOptions): RequestListener {
  const { engine, account, logins, files, config } = options;
  const isHttps = config.publicUrl.startsWith("https:");
  const cookieName = isHttps ? "__Host-session" : "session";
  const safety = isHttps ? { ...SAFETY, "strict-transport-security": "max-age=31536000" } : SAFETY;
  const page = files.get("/index.html")?.body.toString() ?? "";

  function callerOf(request: IncomingMessage): Caller {
    const cookies = (request.headers.cookie ?? "").split(/;\s*/);
    const cookie = cookies.find((part) => part.startsWith(`${cookieName}=`));
    const token = cookie?.slice(cookieName.length + 1) || null;
    // A proxy adds the address it saw at the end. Everything before it could be made up.
    const reported = String(request.headers["x-forwarded-for"] ?? "")
      .split(",")
      .at(-1)
      ?.trim();
    const address = (config.trustProxy && reported) || request.socket.remoteAddress || "";
    const isUse = request.headers[BY_ITSELF] === undefined;
    return { who: token ? logins.findSession(token, isUse) : null, token, address };
  }

  function sessionCookie(token: string | null): string {
    const age = token ? SESSION_LIMIT / 1000 : 0;
    const secure = isHttps ? "; Secure" : "";
    return `${cookieName}=${token ?? ""}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
  }

  /** Stops other websites from sending requests in someone's name. */
  function assertOwnPage(request: IncomingMessage): void {
    const { origin, host, "content-type": type } = request.headers;
    const own = [config.publicUrl, `http://${host}`];
    if (origin !== undefined && !own.includes(origin)) {
      refuse(
        "forbidden",
        "This request came from another website. If this is your own address, set PUBLIC_URL.",
      );
    }
    if (!type?.startsWith("application/json")) refuse("invalid", "Send JSON.");
  }

  async function answerApi(request: IncomingMessage, response: ServerResponse, path: string) {
    if (request.method !== "POST") refuse("missing", "Use POST for this address.");
    assertOwnPage(request);
    const [moduleId = "", name = "", ...rest] = path.slice("/api/".length).split("/");
    if (rest.length > 0) refuse("missing", "There is no such page or action.");
    const caller = callerOf(request);

    if (moduleId === "account") {
      const { input } = await readBody(request, LARGEST_ACCOUNT_BODY);
      const { result, session } = await account.run(name, input, caller);
      if (session !== undefined) response.setHeader("set-cookie", sessionCookie(session));
      return sendJson(response, 200, result ?? null);
    }
    if (!caller.who) return refuse("signedOut", "Please sign in again.");
    const { input, receiptKey, shownTo, shownCurrency } = await readBody(request, LARGEST_BODY);
    if (receiptKey !== undefined && !/^[\w-]{10,64}$/.test(String(receiptKey))) {
      refuse("invalid", "The receipt key is not right.");
    }
    const key = receiptKey === undefined ? undefined : String(receiptKey);
    // Only compared with whoever is signed in. The session alone decides who acts.
    const shown = shownTo === undefined ? undefined : String(shownTo);
    const currency = typeof shownCurrency === "string" ? shownCurrency : undefined;
    const result = engine.run(caller.who, moduleId, name, input, key, shown, currency);
    if (moduleId === "base" && name === "editPerson") logins.endWithoutAccess();
    sendJson(response, 200, result ?? null);
  }

  function answerPage(request: IncomingMessage, response: ServerResponse): void {
    response.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    response.end(brandPage(page, account.brandFor(callerOf(request).who)));
  }

  function answerFile(request: IncomingMessage, response: ServerResponse, file: AppFile): void {
    const usePacked = file.packed && /\bgzip\b/.test(String(request.headers["accept-encoding"]));
    response.writeHead(200, {
      "content-type": file.type,
      // Their names change with their content.
      "cache-control": "public, max-age=31536000, immutable",
      vary: "accept-encoding",
      ...(usePacked && { "content-encoding": "gzip" }),
    });
    response.end(usePacked ? file.packed : file.body);
  }

  function answerGet(request: IncomingMessage, response: ServerResponse, path: string): void {
    const file = files.get(path);
    if (request.method !== "GET" && request.method !== "HEAD") sendText(response, 405);
    else if (path === "/" || path === "/index.html") answerPage(request, response);
    else if (file) answerFile(request, response, file);
    else sendText(response, 404);
  }

  return async (request, response) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    for (const [name, value] of Object.entries(safety)) response.setHeader(name, value);
    try {
      if (path.startsWith("/api/")) await answerApi(request, response, path);
      else answerGet(request, response, path);
    } catch (error) {
      // The rest of a refused body is not read.
      if (!request.complete) response.setHeader("connection", "close");
      const refusal = isDiskFull(error) ? new Refusal("full", DISK_FULL) : error;
      if (refusal instanceof Refusal) {
        const { kind, message, fields, about } = refusal;
        if (kind === "full") console.error(`${request.method} ${path} failed: ${message}`);
        return sendJson(response, STATUS[kind], { kind, message, fields, about });
      }
      console.error(`${request.method} ${path} failed:`, error);
      sendJson(response, 500, { message: "Something went wrong on the server." });
    }
  };
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function sendText(response: ServerResponse, status: 404 | 405): void {
  response.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  response.end("There is nothing at this address.");
}

interface Body {
  input?: unknown;
  receiptKey?: unknown;
  /** The person the screen was drawn for. */
  shownTo?: unknown;
  shownCurrency?: unknown;
}

async function readBody(request: IncomingMessage, limit: number): Promise<Body> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > limit) refuse("invalid", "This is too large to send.");
    parts.push(part);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(parts).toString());
    if (typeof body === "object" && body !== null) return body;
  } catch {
    // Handled below, like any other body that is not an object.
  }
  return refuse("invalid", "Send JSON.");
}
