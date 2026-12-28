"use client";

import { useEffect } from "react";
import { input, updateAxes } from "@/lib/input";
import { useUI } from "@/lib/uiStore";
import { dashRequest, pointerTravel, npcTapLock } from "@/lib/gameState";
import { ensureAudio } from "@/lib/sfx";

const MOVE_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
]);

export default function InputLayer({
  captureRef,
}: {
  captureRef: React.RefObject<HTMLDivElement | null>;
}) {
  useEffect(() => {
    const st = useUI.getState;

    const markTouch = () => {
      if (!st().isTouch) st().patch({ isTouch: true });
    };

    // --- Menü yardımcıları (ESC / mobil geri tuşu) ---
    const openMenu = () =>
      st().patch({ menuOpen: true, menuPanel: "main" });
    const menuBack = () => {
      const s = st();
      if (s.menuPanel === "graphics") s.patch({ menuPanel: "main" });
      else s.patch({ menuOpen: false });
    };

    // --- Klavye ---
    const kd = (e: KeyboardEvent) => {
      if (MOVE_KEYS.has(e.code)) e.preventDefault();
      if (e.code === "Escape" && !e.repeat) {
        // ESC: menü kapalıysa aç, açıksa (grafik panelindeyse ana panele) kapat
        if (!st().menuOpen) openMenu();
        else menuBack();
        return;
      }
      if (st().menuOpen) return; // menü açıkken oyun girdisi alma
      input.keys.add(e.code);
      updateAxes();
      if (e.code === "KeyX" && !e.repeat) {
        ensureAudio();
        dashRequest.queued = true; // takla + patron dash
      }
    };
    const ku = (e: KeyboardEvent) => {
      input.keys.delete(e.code);
      updateAxes();
    };
    const blur = () => {
      input.keys.clear();
      input.joyX = 0;
      input.joyY = 0;
      updateAxes();
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);

    window.addEventListener("touchstart", markTouch, { passive: true });
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches
    ) {
      markTouch();
    }

    // --- Mobil geri tuşu (uygulama kapatma tuşu) → menü ---
    // Geri basılışında sayfadan ayrılmak yerine menü açılır; her
    // popstate'ten sonra yeniden state push'lanır.
    try {
      history.pushState({ nbb: "game" }, "");
    } catch {
      /* yoksay */
    }
    const onPop = () => {
      if (!st().menuOpen) openMenu();
      else menuBack();
      try {
        history.pushState({ nbb: "game" }, "");
      } catch {
        /* yoksay */
      }
    };
    window.addEventListener("popstate", onPop);

    // --- Kamera sürükleme + çift dokunuş ---
    const el = captureRef.current;
    let camId: number | null = null;
    let lx = 0;
    let ly = 0;
    let lastDownT = 0;

    const pd = (e: PointerEvent) => {
      ensureAudio();
      if (camId !== null) return;
      camId = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
      pointerTravel.last = 0;
      const nowT = performance.now();
      // NPC'ye başlayan dokunuşlar elmas toplama içindir — dash tetiklemez
      const npcLocked = nowT < npcTapLock.until;
      // çift dokunuş / çift tıklama → takla dash
      if (!npcLocked && nowT - lastDownT < 350 && e.pointerType !== "mouse") {
        dashRequest.queued = true;
      }
      // farede de çift tık çalışsın (aynı eşiği kullan)
      if (
        !npcLocked &&
        e.pointerType === "mouse" &&
        nowT - lastDownT < 350
      ) {
        dashRequest.queued = true;
      }
      lastDownT = nowT;
      try {
        el?.setPointerCapture(e.pointerId);
      } catch {
        /* yoksay */
      }
    };
    const pm = (e: PointerEvent) => {
      if (e.pointerId !== camId) return;
      const dx = e.clientX - lx;
      const dy = e.clientY - ly;
      pointerTravel.last += Math.hypot(dx, dy);
      input.camDx += dx;
      input.camDy += dy;
      lx = e.clientX;
      ly = e.clientY;
    };
    const pu = (e: PointerEvent) => {
      if (e.pointerId !== camId) return;
      camId = null;
    };

    el?.addEventListener("pointerdown", pd);
    el?.addEventListener("pointermove", pm);
    el?.addEventListener("pointerup", pu);
    el?.addEventListener("pointercancel", pu);

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      input.zoom += e.deltaY * 0.006;
    };
    el?.addEventListener("wheel", wheel, { passive: false });

    const ctx = (e: MouseEvent) => e.preventDefault();
    el?.addEventListener("contextmenu", ctx);

    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      window.removeEventListener("touchstart", markTouch);
      window.removeEventListener("popstate", onPop);
      el?.removeEventListener("pointerdown", pd);
      el?.removeEventListener("pointermove", pm);
      el?.removeEventListener("pointerup", pu);
      el?.removeEventListener("pointercancel", pu);
      el?.removeEventListener("wheel", wheel);
      el?.removeEventListener("contextmenu", ctx);
    };
  }, [captureRef]);

  return null;
}
