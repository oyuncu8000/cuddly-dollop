"use client";

import React, { useEffect, useRef, useState } from "react";
import { PRELOAD_LIST } from "@/lib/arena";
import { fetchGlbCached } from "@/lib/assetCache";
import { ensureAudio } from "@/lib/sfx";
import {
  getLocalName,
  getLocalCoins,
  setLocalName,
  pushScore,
  fetchScores,
  type ScoreRow,
} from "@/lib/scores";
import { useUI } from "@/lib/uiStore";

type Props = {
  onDone: () => void;
};

export default function Gate({ onDone }: Props) {
  // ---- indirme durumu ----
  const [bytes, setBytes] = useState(0);
  const [total, setTotal] = useState(0);
  const [label, setLabel] = useState("Hazırlanıyor");
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // ---- kullanıcı adı ----
  const [name, setName] = useState("");
  const needName = !getLocalName();
  const [step, setStep] = useState<"load" | "name">(needName ? "load" : "load");
  const inputRef = useRef<HTMLInputElement>(null);
  const perFile = useRef(new Map<string, { loaded: number; tot: number }>());

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        for (const item of PRELOAD_LIST) {
          if (!alive) return;
          setLabel(item.label);
          await fetchGlbCached(item.url, (loaded, tot) => {
            if (!alive) return;
            // toplamı aşamalı öğreniyoruz: bilinen toplamları biriktir
            perFile.current.set(item.url, { loaded, tot });
            let sumL = 0;
            let sumT = 0;
            perFile.current.forEach((v) => {
              sumL += v.loaded;
              sumT += v.tot;
            });
            setBytes(sumL);
            if (sumT > 0) setTotal(sumT);
          });
        }
        if (!alive) return;
        setReady(true);
        if (getLocalName()) {
          // isim varsa doğrudan oyuna (coin bakiyesi local'den)
          useUI.getState().patch({ username: getLocalName()! });
          useUI.getState().setCoins(getLocalCoins());
          void fetchScores().then((rows: ScoreRow[]) =>
            useUI.getState().setLeaderboard(rows)
          );
          onDone();
        } else {
          setStep("name");
        }
      } catch (e) {
        setErr(
          "Modeller indirilemedi. İnternet bağlantını kontrol edip sayfayı yenile."
        );
        console.error(e);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pct = total > 0 ? Math.min(100, (bytes / total) * 100) : 0;
  const cached = total > 0 && bytes >= total;

  const submit = () => {
    const uname = name.trim().slice(0, 16) || "Pilot";
    ensureAudio();
    setLocalName(uname);
    // önceki oturumun coin bakiyesini geri yükle
    useUI.getState().patch({ username: uname });
    useUI.getState().setCoins(getLocalCoins());
    pushScore(uname, getLocalCoins() || 0);
    void fetchScores().then((rows: ScoreRow[]) =>
      useUI.getState().setLeaderboard(rows)
    );
    onDone();
  };

  return (
    <div className="gate">
      <div className="gate-card">
        {err ? (
          <>
            <div className="gate-title">HATA</div>
            <div className="gate-sub">{err}</div>
          </>
        ) : step === "load" ? (
          <>
            <div className="gate-title">NEON BYTE BUNNY</div>
            <div className="gate-sub">
              {cached
                ? "Modeller hazır — önbelleğe kaydedildi, bir daha indirilmez"
                : "Modeller indiriliyor (ilk girişte bir kez, sonra önbellekten)"}
            </div>
            <div className="gate-bar">
              <div className="gate-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="gate-meta">
              {label} · {pct.toFixed(0)}%
            </div>
          </>
        ) : (
          <>
            <div className="gate-title">PİLOT KAYDI</div>
            <div className="gate-sub">Oyuna başlamadan kullanıcı adını gir</div>
            <input
              ref={inputRef}
              className="gate-input"
              placeholder="KULLANICI ADI"
              maxLength={16}
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
              }}
            />
            <button className="gate-btn" onClick={submit}>
              OYUNA BAŞLA
            </button>
          </>
        )}
      </div>
    </div>
  );
}
