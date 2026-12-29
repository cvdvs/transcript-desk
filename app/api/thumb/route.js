import { NextResponse } from "next/server";
import { fetchImage } from "../../../lib/remote-image";

export const dynamic = "force-dynamic";

// Same-origin image proxy so the ASCII renderer can read thumbnail pixels
// (remote CDNs block canvas access via CORS). It hands on pictures and nothing
// else: a web page that came through here would count as one of our own.
export async function GET(request) {
  const url = new URL(request.url).searchParams.get("url");
  if (!url || !/^https?:\/\//i.test(url)) {
    return NextResponse.json({ error: "bad url" }, { status: 400 });
  }
  try {
    const { type, data } = await fetchImage(url);
    return new Response(data, {
      headers: {
        "content-type": type, // next.config.mjs adds nosniff and a policy that lets nothing run
        "cache-control": "public, max-age=604800",
      },
    });
  } catch {
    return NextResponse.json({ error: "fetch failed" }, { status: 502 });
  }
}
