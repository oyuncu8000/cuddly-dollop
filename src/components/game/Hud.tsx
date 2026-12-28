"use client";

import { useUI } from "@/lib/uiStore";
import type { ScoreRow } from "@/lib/scores";

export default function Hud() {
  const hasFlown = useUI((s) => s.hasFlown);
  const isTouch = useUI((s) => s.isTouch);
  const username = useUI((s) => s.username);
  const coins = useUI((s) => s.coins);
  const leaderboard = useUI((s) => s.leaderboard);
  const boxesCollected = useUI((s) => s.boxesCollected);

  // kendi satırımızı garanti edip sırala
  const rows: ScoreRow[] = [
    ...leaderboard.filter((r) => r.name !== username),
    { name: username || "Pilot", coins, me: true },
  ]
    .sort((a, b) => b.coins - a.coins)
    .slice(0, 8);

  return (
    <div className="hud-root">
      <div className="hud-title">
        <div className="t1">NEON BYTE BUNNY</div>
        <div className="t2">SÜZÜLME PROTOKOLÜ</div>
      </div>

      {/* sol skor tablosu */}
      <div className="board">
        <div className="bh">SKOR TABLOSU</div>
        {rows.map((r, i) => (
          <div key={`${r.name}-${i}`} className={`brow ${r.me ? "me" : ""}`}>
            <span className="bn">
              <i className={`bdot ${i === 0 ? "top" : ""}`} />
              {r.name}
            </span>
            <span className="bc">{r.coins}</span>
          </div>
        ))}
        <div className="bfoot">{boxesCollected} KUTU · ZEMİN BÜYÜYOR</div>
      </div>

      <div className={`hud-start ${hasFlown ? "hidden" : ""}`}>
        <div className="big">SÜZÜL</div>
        <div className="sub">
          {isTouch
            ? "JOYSTICK İLE HAVLA — BIRAKINCA SÜZÜLEREK İN"
            : "BİR YÖNE BAS — HAVLA, SÜZÜL, İN"}
        </div>
      </div>

      <div className="hud-hint">
        {isTouch ? (
          <span>
            <b>JOYSTICK</b> UÇUŞ · <b>SAĞ TARAF</b> KAMERA ·{" "}
            <b>ÇİFT DOKUN</b> PATRON DASH
          </span>
        ) : (
          <span>
            <b>WASD</b> UÇUŞ · <b>SÜRÜKLE</b> KAMERA · <b>X</b> PATRON DASH ·{" "}
            <b>KUTUYA TIKLA</b> +10 COIN
          </span>
        )}
      </div>
    </div>
  );
}
