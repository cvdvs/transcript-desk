// Fetches one picture from the open internet, for /api/thumb. The address comes
// from a web page, so it can be anything. It has to lead to a public server, a
// redirect is checked like a new address, and what comes back has to be a
// picture by its own first bytes, whatever the server calls it.

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15000;

// this Mac, home networks, the tailnet (100.64/10) and ranges nobody uses in public
const CLOSED = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/3", "2001::/32", "2002::/16",
];

function isPublic(ip) {
  const v6 = net.isIPv6(ip);
  const open = new net.BlockList();
  open.addSubnet("2000::", 3, "ipv6"); // the only public part of IPv6
  if (v6 && !open.check(ip, "ipv6")) return false;
  // also the networks this Mac is on right now: home IPv6 addresses look public
  const mine = Object.values(os.networkInterfaces()).flat().map((a) => a.cidr);
  const closed = new net.BlockList();
  for (const range of [...CLOSED, ...mine.filter(Boolean)]) {
    const [address, bits] = range.split("/");
    closed.addSubnet(address, Number(bits), net.isIPv6(address) ? "ipv6" : "ipv4");
  }
  return !closed.check(ip, v6 ? "ipv6" : "ipv4");
}

// The connection goes to exactly the addresses this hands over, so a name can't
// answer with a public address here and a private one a moment later.
function lookup(name, options, done) {
  dns.lookup(name, { ...options, all: true }, (err, found = []) => {
    const ok = found.filter((a) => isPublic(a.address));
    if (err || !ok.length) return done(err || new Error("not a public address"));
    if (options.all) done(null, ok);
    else done(null, ok[0].address, ok[0].family);
  });
}

function get(url, signal) {
  const ip = url.hostname.replace(/^\[|\]$/g, ""); // a bare address is never looked up
  if (net.isIP(ip) && !isPublic(ip)) throw new Error("not a public address");
  const options = {
    agent: false,
    lookup,
    signal,
    headers: {
      "user-agent": "Mozilla/5.0 (Macintosh) TranscriptDesk/1.0",
      accept: "image/*",
      "accept-encoding": "identity",
    },
  };
  return new Promise((resolve, reject) => {
    const client = { "http:": http, "https:": https }[url.protocol];
    if (!client) throw new Error("not a web address");
    client
      .get(url, options, resolve)
      .on("error", reject)
      .on("close", () => reject(new Error("no answer"))); // some odd replies (101) end without an error
  });
}

function imageType(data) {
  const head = data.toString("latin1", 0, 12);
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  if (/^RIFF[^]{4}WEBP$/.test(head)) return "image/webp";
  if (/^[^]{4}ftypavi[fs]$/.test(head)) return "image/avif";
  return null;
}

export async function fetchImage(address) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await get(url, signal);
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    const parts = [];
    let size = 0;
    for await (const part of res) {
      size += part.length;
      if (res.statusCode !== 200 || size > MAX_BYTES) throw new Error("not a usable answer"); // leaving the loop hangs up
      parts.push(part);
    }
    const data = Buffer.concat(parts);
    const type = imageType(data);
    if (!type) throw new Error("not a picture");
    return { type, data };
  }
  throw new Error("too many redirects");
}
