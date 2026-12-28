// React dışı paylaşılan oyun durumu: her karede yazılan/okunan basit modül objesi.
// (React state 60fps güncelleme için uygun değil.)

import { MINE } from "./arena";
import { useUI } from "./uiStore";

export const playerState = {
  px: 0,
  pz: 0,
  feetY: 0,
};

export const teleportRequest = {
  pending: false,
  x: 0,
  y: 0,
  z: 0,
};

// dash başlatma talebi (X tuşu / çift dokunuş)
export const dashRequest = {
  queued: false,
};

// son dokunuşun sürükleme mesafesi (px) — kutuya tıklama ile kamera
// sürüklemesini ayırt etmek için
export const pointerTravel = {
  last: 0,
};

// Binalar (Buildings bileşeni yazar, Player çarpışma için okur)
export const buildingList = {
  items: [] as { x: number; z: number; r: number }[],
};

// NPC'ye dokunuş kilidi: NPC'ye çift dokunuş elmas toplar, patron dash'i
// tetiklemesin diye kısa bir süre dash kuyruğu bloklanır.
export const npcTapLock = {
  until: 0,
};

/* ---------- Maden ışınlanması ---------- */

const mineLock = { until: 0 };

function fadeTeleport(inside: boolean, x: number, y: number, z: number) {
  const ui = useUI.getState();
  ui.setMineFlash(1); // ekran kararır
  window.setTimeout(() => {
    useUI.getState().setMineInside(inside);
    teleportRequest.pending = true;
    teleportRequest.x = x;
    teleportRequest.y = y;
    teleportRequest.z = z;
    dashRequest.queued = false;
    useUI.getState().setMineFlash(2); // ekrandan çık
    window.setTimeout(() => useUI.getState().setMineFlash(0), 420);
  }, 430);
}

/** Yüzey girişine girildi → yer altı mağaraya in. */
export function enterMine() {
  const now = performance.now();
  if (now < mineLock.until || useUI.getState().mineInside) return;
  mineLock.until = now + 2000;
  fadeTeleport(true, MINE.x, MINE.caveFloor + 1.4, MINE.z);
}

/** Mağara çıkış portalına girildi → yüzeye dön. */
export function exitMine() {
  const now = performance.now();
  if (now < mineLock.until || !useUI.getState().mineInside) return;
  mineLock.until = now + 2000;
  fadeTeleport(false, MINE.exitOut.x, 0.12, MINE.exitOut.z);
}
