import { NextResponse } from "next/server";
import { refuse } from "./lib/gate";

const dev = process.env.NODE_ENV === "development"; // hot reload needs eval and a socket

// What a page may load and run. Scripts run only from our own files or with the
// one-time code of this page load, so a script hidden in saved text has no way in.
const pagePolicy = (nonce) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${dev ? " 'unsafe-eval'" : ""}`,
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https: http:", // articles keep their pictures
    "frame-src https://www.youtube-nocookie.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

export function middleware(request) {
  const refused = refuse(request);
  if (refused) return refused;
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next(); // policy: next.config.mjs

  const nonce = crypto.randomUUID();
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", pagePolicy(nonce)); // Next takes the code for its scripts from here
  headers.set("x-nonce", nonce); // app/layout.js takes it from here
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", pagePolicy(nonce));
  return response;
}

// everything but the two upload routes, see lib/gate.js
export const config = { matcher: ["/((?!api/notes/upload$|api/notes/[^/]+/shots$).*)"] };
