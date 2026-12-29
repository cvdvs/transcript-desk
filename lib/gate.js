// Who may use this app. It only listens on this Mac, but any web page open in a
// browser here can send requests to a local address too, so each request has to
// show that it belongs:
//   1. It was sent to a name we know. A hostile site can point a name of its own
//      at 127.0.0.1 and read every answer, but the request still carries that name.
//   2. If another page sent it, it opens one of our pages, the way a link does.
//      Anything else is refused. Programs on this Mac (curl, the Mac app) don't
//      send the headers this reads, so they pass.
//   3. A POST says it carries JSON, or form data for an upload. Another site
//      can't claim JSON without asking us first, and we never say yes.
// middleware.js asks this for every request except the two upload routes, which
// ask it themselves: Next cuts a body that passes through middleware at 10 MB.

// Other names the app is reached by, such as a tailnet name: TD_HOSTS in .env.local
const HOSTS = `localhost,127.0.0.1,${process.env.TD_HOSTS || ""}`.toLowerCase().split(/[\s,]+/).filter(Boolean);

function fromAnotherPage(request, host) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true; // "null": a sandboxed page or a file
  }
}

const no = (status, error) => Response.json({ error }, { status });

// The refusal to send back, or null when the request may go on.
export function refuse(request, bodyType = "application/json") {
  const host = (request.headers.get("host") || "").toLowerCase();
  if (!HOSTS.includes(host.replace(/:\d+$/, ""))) {
    return no(403, "Transcript Desk doesn't know this address. Add its name to TD_HOSTS in .env.local, then restart the app.");
  }
  const opensPage =
    request.method === "GET" &&
    request.headers.get("sec-fetch-dest") === "document" &&
    !new URL(request.url).pathname.startsWith("/api/");
  if (!opensPage && fromAnotherPage(request, host)) {
    return no(403, "Transcript Desk only answers its own pages.");
  }
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (request.method === "POST" && type !== bodyType) {
    return no(415, `Reload the page and try again: this has to be sent as ${bodyType}.`);
  }
  return null;
}
