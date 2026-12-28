"use client";

import { useEffect, useRef, useState } from "react";
import { useUI, type Quality } from "@/lib/uiStore";
import { input, updateAxes } from "@/lib/input";

const QUALITY_LABELS: { q: Quality; label: string; desc: string }[] = [
  { q: "low", label: "DÜŞÜK", desc: "Akıcılık öncelikli — efektler kapalı" },
  { q: "medium", label: "ORTA", desc: "Dengeli görüntü" },
  { q: "high", label: "YÜKSEK", desc: "Tam parlaklık ve netlik" },
];

export default function GameMenu() {
  const menuOpen = useUI((s) => s.menuOpen);
  const panel = useUI((s) => s.menuPanel);
  const quality = useUI((s) => s.quality);
  const setQuality = useUI((s) => s.setQuality);
  const [soon, setSoon] = useState(false);
  const soonTimer = useRef<number | null>(null);

  // menü açıkken girdileri sıfırla (takılı tuş/joystick kalmasın)
  useEffect(() => {
    if (!menuOpen) return;
    input.keys.clear();
    input.joyX = 0;
    input.joyY = 0;
    updateAxes();
    return () => {
      if (soonTimer.current) window.clearTimeout(soonTimer.current);
    };
  }, [menuOpen]);

  if (!menuOpen) return null;

  const close = () => useUI.getState().patch({ menuOpen: false });
  const toGraphics = () => useUI.getState().patch({ menuPanel: "graphics" });
  const toMain = () => useUI.getState().patch({ menuPanel: "main" });
  const cosmetics = () => {
    setSoon(true);
    if (soonTimer.current) window.clearTimeout(soonTimer.current);
    soonTimer.current = window.setTimeout(() => setSoon(false), 1600);
  };

  return (
    <div className="menu-overlay">
      {panel === "main" ? (
        <div className="menu-card">
          <div className="menu-title">OYUN MENÜSÜ</div>
          <button className="menu-btn" onClick={close}>
            OYUNA DEVAM ET
          </button>
          <button className="menu-btn" onClick={toGraphics}>
            GRAFİK AYARLARI
          </button>
          <button className="menu-btn disabled" onClick={cosmetics}>
            KOZMETİK
            <span className="menu-chip">ÇOK YAKINDA</span>
          </button>
          {soon && <div className="menu-note">Kozmetik özelliği çok yakında!</div>}
        </div>
      ) : (
        <div className="menu-card">
          <div className="menu-title">GRAFİK AYARLARI</div>
          {QUALITY_LABELS.map((o) => (
            <button
              key={o.q}
              className={`menu-btn ${quality === o.q ? "selected" : ""}`}
              onClick={() => setQuality(o.q)}
            >
              {o.label}
              <span className="menu-desc">{o.desc}</span>
            </button>
          ))}
          <button className="menu-btn small" onClick={toMain}>
            GERİ
          </button>
        </div>
      )}
    </div>
  );
}
