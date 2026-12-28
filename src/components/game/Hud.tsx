"use client";

import { useEffect, useState } from "react";
import { useUI } from "@/lib/uiStore";
import type { ScoreRow } from "@/lib/scores";

export default function Hud() {
  const hasFlown = useUI((s) => s.hasFlown);
  const isTouch = useUI((s) => s.isTouch);
  const username = useUI((s) => s.username);
  const coins = useUI((s) => s.coins);
  const leaderboard = useUI((s) => s.leaderboard);
  const boxesCollected = useUI((s) => s.boxesCollected);
  const mineFlash = useUI((s) => s.mineFlash);
  const diamondGain = useUI((s) => s.diamondGain);

  // elmas puanı bildirimi (1.7 sn görünür)
  const [toastAt, setToastAt] = useState(0);
  useEffect(() => {
    if (!diamondGain) return;
    setToastAt(Date.now());
    const id = window.setTimeout(() => setToastAt(0), 1700);
    return () => window.clearTimeout(id);
  }, [diamondGain]);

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
            <b>ÇİFT DOKUN</b> PATRON DASH · <b>ELMASLI NPC'YE ÇİFT DOKUN</b>{" "}
            +15 · <b>GERİ TUŞU</b> MENÜ
          </span>
        ) : (
          <span>
            <b>WASD</b> UÇUŞ · <b>SÜRÜKLE</b> KAMERA · <b>X</b> PATRON DASH ·{" "}
            <b>KUTUYA TIKLA</b> +10 COIN · <b>SAĞ TIK NPC</b> +15 💎 ·{" "}
            <b>ESC</b> MENÜ
          </span>
        )}
      </div>

      {/* elmas puan bildirimi */}
      {toastAt > 0 && (
        <div className="gain-toast">
          <span className="gt-diamond">💎</span> +15 PUAN
        </div>
      )}

      {/* maden ışınlanma karartması */}
      <div className={`mine-fade ${mineFlash === 1 ? "on" : ""}`} />
    </div>
  );
}
