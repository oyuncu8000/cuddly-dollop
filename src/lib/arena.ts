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

// Uzak model URL'leri — zip'e gömülmez, ilk girişte indirilip
// IndexedDB'ye kaydedilir (bir kez indirilir, sonra önbellekten).
export const MODEL_URLS = {
  bunny: "https://pub-97f4347a533e4c7db3f7928addfe455b.r2.dev/Neon%20Byte%20Bunny-compressed.glb",
  cube: "https://fs.lellm.one/Neon%20Equation%20Cube.glb",
  building: "https://fs.lellm.one/Asi_archi.glb",
  boss: "https://fs.lellm.one/dimension_raid_boss_phase_2_summoners_war.glb",
  npc: "https://fs.lellm.one/cyberpunk_character.glb",
  world: "https://fs.lellm.one/starry_night.glb",
} as const;

export const PRELOAD_LIST: { url: string; label: string }[] = [
  { url: MODEL_URLS.bunny, label: "Neon Byte Bunny" },
  { url: MODEL_URLS.world, label: "Starry Night Dünya" },
  { url: MODEL_URLS.building, label: "Binalar" },
  { url: MODEL_URLS.cube, label: "Şans Kutuları" },
  { url: MODEL_URLS.boss, label: "Boyut Patronu" },
  { url: MODEL_URLS.npc, label: "Siberpunk Kaşifler" },
];
