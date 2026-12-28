// Arena boyutları: kutu toplandıkça zemin büyür.
export const ARENA_START_W = 112;
export const ARENA_START_D = 63;
export const ARENA_MAX_W = 168;
export const ARENA_MAX_D = 94.5;
export const GROW_FACTOR = 1.06; // her kutu: %6 büyüme

export const BOUND_MARGIN = 4;

export function boundsFor(w: number, d: number) {
  return {
    bx: w / 2 - BOUND_MARGIN,
    bz: d / 2 - BOUND_MARGIN,
  };
}

// starry_night.glb arazi yamaları ±24 birim kaplar (Plane_1 grubu)
export const WORLD_TERRAIN_SPAN = 48;

/* ---------- Maden biyomu (yer altı) ---------- */
const MX = 26;
const MZ = -12;
// girişten arena merkezine ters yön (mağara çıkışı / dışarı çıkış için)
const ODX = MX / Math.hypot(MX, MZ);
const ODZ = MZ / Math.hypot(MX, MZ);
const CAVE_FLOOR = -38;

export const MINE = {
  // yer altı mağara merkezi (magical_abandoned_mine.glb artık YALNIZCA
  // yer altında dekor olarak var; ana dünyada yalnızca portal görünür)
  x: MX,
  z: MZ,
  rotY: Math.atan2(-MX, -MZ), // dekorun yüzü arena merkezine baksın
  // giriş portalı (mana_fantasy_teamed_portal.glb): arena merkezine bakan
  // kapı — oyuncu içinden geçince yer altı madenine ışınlanır
  portal: {
    x: MX - ODX * 5.6,
    z: MZ - ODZ * 5.6,
    rotY: 0, // aşağıda dolduruluyor
  },
  enterR: 3.2, // portala bu kadar yaklaşınca yer altına inilir
  // yer altı mağara
  caveFloor: CAVE_FLOOR,
  caveRadius: 26, // kubbe yarıçapı
  playRadius: 20, // oyuncunun yer altında oynayabileceği yarıçap
  // madende alçak süzülme: zıplama/yükselme yok, hover kilidi
  hover: 1.15, // mağarada süzülme yüksekliği (tabana göre)
  hoverMax: 2.0, // kesin üst sınır — uçulamaz
  // mağara içindeki çıkış portalı — normal dünyaya dönüş SADECE buradan
  exit: { x: MX + ODX * 15, z: MZ + ODZ * 15 },
  // yüzeyde ışınlanınca çıkılan nokta (yeniden tetiklemesin diye girişin dışında)
  exitOut: { x: MX + ODX * 7, z: MZ + ODZ * 7 },
  // NPC'lerin madencilik yaptığı damar noktaları (mağara merkezine göre)
  workSpots: [0.5, 1.75, 3.0, 4.25, 5.5].map((a) => ({
    x: MX + Math.sin(a) * 7.5,
    z: MZ + Math.cos(a) * 7.5,
  })),
} as const;
// portal yüzü arena merkezine baksın
(MINE.portal as { rotY: number }).rotY = Math.atan2(
  -MINE.portal.x,
  -MINE.portal.z
);

// NPC maden döngüsü
export const MINE_WORK_TIME = 55; // madende bekleme (saniye)

// Uzak model URL'leri — zip'e gömülmez, ilk girişte indirilip
// IndexedDB'ye kaydedilir (bir kez indirilir, sonra önbellekten).
export const MODEL_URLS = {
  bunny: "https://pub-97f4347a533e4c7db3f7928addfe455b.r2.dev/Neon%20Byte%20Bunny-compressed.glb",
  cube: "https://fs.lellm.one/Neon%20Equation%20Cube.glb",
  building: "https://fs.lellm.one/Asi_archi.glb",
  boss: "https://fs.lellm.one/dimension_raid_boss_phase_2_summoners_war.glb",
  npc: "https://fs.lellm.one/cyberpunk_character.glb",
  world: "https://fs.lellm.one/starry_night.glb",
  mine: "https://fs.lellm.one/magical_abandoned_mine.glb",
  diamond: "https://fs.lellm.one/diamond.glb",
  portal: "https://fs.lellm.one/mana_fantasy_teamed_portal.glb",
} as const;

export const PRELOAD_LIST: { url: string; label: string }[] = [
  { url: MODEL_URLS.bunny, label: "Neon Byte Bunny" },
  { url: MODEL_URLS.world, label: "Starry Night Dünya" },
  { url: MODEL_URLS.building, label: "Binalar" },
  { url: MODEL_URLS.cube, label: "Şans Kutuları" },
  { url: MODEL_URLS.boss, label: "Boyut Patronu" },
  { url: MODEL_URLS.npc, label: "Siberpunk Kaşifler" },
  { url: MODEL_URLS.mine, label: "Terkedilmiş Maden" },
  { url: MODEL_URLS.diamond, label: "Elmas" },
  { url: MODEL_URLS.portal, label: "Büyü Portalı" },
];
