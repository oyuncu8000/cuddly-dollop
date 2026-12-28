// GLB proxy: model sunucularında CORS başlığı yok; tarayıcı doğrudan
// çekemez. Sunucu tarafında indirip aynen stream ederiz. Yanıt
// `immutable` cache başlıklı olduğundan tarayıcı HTTP önbelleğine de girer.
import type { NextRequest } from "next/server";
import { MODEL_URLS } from "@/lib/arena";

export const dynamic = "force-dynamic";

const ALLOWED = new Set<string>(Object.values(MODEL_URLS));

export async function GET(req: NextRequest) {
  // searchParams.get zaten bir kez decode eder — ikinci decode YAPMA
  // (yoksa %20 boşluğa düşer ve beyaz liste eşleşmez)
  const url = req.nextUrl.searchParams.get("u") || "";
  if (!ALLOWED.has(url)) {
    return new Response("forbidden", { status: 403 });
  }
  try {
    const upstream = await fetch(url, { cache: "no-store" });
    if (!upstream.ok || !upstream.body) {
      return new Response("upstream error", { status: 502 });
    }
    const headers = new Headers();
    headers.set(
      "content-type",
      upstream.headers.get("content-type") || "application/octet-stream"
    );
    const len = upstream.headers.get("content-length");
    if (len) headers.set("content-length", len);
    headers.set("cache-control", "public, max-age=31536000, immutable");
    return new Response(upstream.body, { status: 200, headers });
  } catch {
    return new Response("proxy error", { status: 502 });
  }
}
