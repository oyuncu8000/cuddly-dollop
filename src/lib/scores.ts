// Skor tablosu istemcisi. Vercel Postgres varsa /api/scores üzerinden
// kalıcı kayıt; yoksa sadece localStorage (oyun yine çalışır).

export type ScoreRow = { name: string; coins: number; me?: boolean };

const LS_NAME = "nbb_username";
const LS_COINS = "nbb_coins";

export function getLocalName(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(LS_NAME);
}

export function setLocalName(name: string) {
  localStorage.setItem(LS_NAME, name);
}

export function getLocalCoins(): number {
  if (typeof window === "undefined") return 0;
  return Number(localStorage.getItem(LS_COINS) || 0);
}

export function setLocalCoins(coins: number) {
  localStorage.setItem(LS_COINS, String(coins));
}

let postTimer: ReturnType<typeof setTimeout> | null = null;

/** Coin değişince çağır: local'e yaz + sunucuya (varsa) gecikmeli gönder. */
export function pushScore(name: string, coins: number) {
  setLocalCoins(coins);
  if (postTimer) clearTimeout(postTimer);
  postTimer = setTimeout(() => {
    void fetch("/api/scores", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, coins }),
    }).catch(() => {});
  }, 1200);
}

/** Skor tablosunu sunucudan çek (yoksa boş). */
export async function fetchScores(): Promise<ScoreRow[]> {
  try {
    const res = await fetch("/api/scores", { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { rows?: { name: string; coins: number }[] };
    return (data.rows || []).map((r) => ({ name: r.name, coins: r.coins }));
  } catch {
    return [];
  }
}
