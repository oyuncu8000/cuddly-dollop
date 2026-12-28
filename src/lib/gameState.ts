// React dışı paylaşılan oyun durumu: her karede yazılan/okunan basit modül objesi.
// (React state 60fps güncelleme için uygun değil.)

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
