-- Vercel Postgres (Neon) uyumlu skor tablosu şeması.
-- Deploy sonrası: psql $DATABASE_URL -f sql/schema.sql
-- (API route ilk çağrıda tabloyu kendisi de oluşturur.)
CREATE TABLE IF NOT EXISTS scores (
  username TEXT PRIMARY KEY,
  coins INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
