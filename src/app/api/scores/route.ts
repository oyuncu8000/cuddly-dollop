// Skor tablosu API'si. Vercel'e deploy edilirken POSTGRES_URL (Vercel
// Postgres / Neon) tanımlıysa kalıcı SQL tablosuna yazar; tanımlı değilse
// oyun yine çalışır (persisted: false) ve skorlar localStorage'da yaşar.
// Tablo: sql/schema.sql  →  CREATE TABLE scores (username TEXT PRIMARY KEY, coins INTEGER NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type SqlFn = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<{ rows: Record<string, unknown>[] }>;

async function getSql(): Promise<SqlFn | null> {
  if (!process.env.POSTGRES_URL && !process.env.DATABASE_URL) return null;
  try {
    const mod = await import("@vercel/postgres");
    return mod.sql as unknown as SqlFn;
  } catch {
    return null;
  }
}

export async function GET() {
  const sql = await getSql();
  if (!sql) {
    return NextResponse.json({ ok: true, persisted: false, rows: [] });
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS scores (
        username TEXT PRIMARY KEY,
        coins INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    const q = await sql`
      SELECT username, coins FROM scores ORDER BY coins DESC LIMIT 10`;
    return NextResponse.json({
      ok: true,
      persisted: true,
      rows: q.rows.map((r) => ({
        name: String(r.username),
        coins: Number(r.coins),
      })),
    });
  } catch {
    return NextResponse.json({ ok: false, persisted: true, rows: [] });
  }
}

export async function POST(req: Request) {
  let name = "";
  let coins = 0;
  try {
    const body = (await req.json()) as { name?: string; coins?: number };
    name = String(body.name || "").trim().slice(0, 24);
    coins = Math.max(0, Math.floor(Number(body.coins) || 0));
  } catch {
    /* boşver */
  }
  if (!name) return NextResponse.json({ ok: false, persisted: false });

  const sql = await getSql();
  if (!sql) return NextResponse.json({ ok: true, persisted: false });

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS scores (
        username TEXT PRIMARY KEY,
        coins INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    await sql`
      INSERT INTO scores (username, coins, updated_at)
      VALUES (${name}, ${coins}, now())
      ON CONFLICT (username)
      DO UPDATE SET coins = GREATEST(scores.coins, ${coins}), updated_at = now()`;
    return NextResponse.json({ ok: true, persisted: true });
  } catch {
    return NextResponse.json({ ok: false, persisted: true });
  }
}
