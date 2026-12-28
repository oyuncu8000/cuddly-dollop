"use client";

import React, { useEffect, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import {
  MODEL_URLS,
  MINE,
  MINE_WORK_TIME,
  ARENA_START_W,
  ARENA_MAX_W,
  boundsFor,
} from "@/lib/arena";
import { useUI } from "@/lib/uiStore";
import { playerState, npcTapLock } from "@/lib/gameState";
import { pushScore, fetchScores } from "@/lib/scores";
import { sfxCoin } from "@/lib/sfx";

const lite =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("lite");

/* NPC uçuş sabitleri */
const NPC_H = 2.1; // model boyu
const ALT_MIN = 2.55; // oyuncuyla aynı yükseklik (hover ≈ 2.7)
const ALT_MAX = 3.0;
const SPEED_MIN = 5.5;
const SPEED_MAX = 9;
const FLEE_DIST = 4.6; // oyuncuya bu kadar yaklaşınca yön değiştirir
const HARD_DIST = 1.5; // asla temas etmez: sert itme sınırı
const NPC_SEP = 2.8; // NPC'ler arasıminimum mesafe
const BOB_AMP = 0.22;
const DIAMOND_H = 0.62; // kafa üstü elmas boyu
const TRANSIT_T = 0.9; // inip çıkma süresi
const MINE_TRIP_CHANCE = 0.35; // hedef seçiminde madene gitme olasılığı

const damp = THREE.MathUtils.damp;
const dampAngle = (cur: number, target: number, lambda: number, dt: number) => {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-lambda * dt));
};
const easeIn = (k: number) => k * k;
const easeOut = (k: number) => 1 - (1 - k) * (1 - k);

type NPCState = "roam" | "toMine" | "descend" | "work" | "leave" | "ascend";

type NPCInst = {
  x: number;
  z: number;
  alt: number;
  tx: number;
  tz: number;
  talt: number;
  heading: number;
  speed: number;
  wait: number;
  state: NPCState;
  timer: number;
  spotIdx: number;
  hasDiamond: boolean;
  root: THREE.Group;
  model: THREE.Group;
  diamond: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  yawOff: number;
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 14), 1 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zemin büyüme oranına göre hedef NPC sayısı (tam büyüyünce 4) */
function targetCount(arenaW: number): number {
  const st = ARENA_START_W;
  const mx = ARENA_MAX_W;
  const p = Math.max(0, Math.min(1, (arenaW - st) / (mx - st)));
  if (p >= 1) return 4;
  return 1 + Math.floor(p * 3); // 1, 2, 3
}

/** Malzemeleri kendi dokusuyla kendinden aydınlık yap (neon stil) */
function boostMaterials(o: THREE.Object3D | null, intensity = 1.3) {
  if (!o) return;
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    if (!m) return;
    (Array.isArray(m) ? m : [m]).forEach((mm) => {
      const std = mm as THREE.MeshStandardMaterial;
      if (std.map) {
        std.emissiveMap = std.map;
        std.emissive = new THREE.Color("#ffffff");
      }
      std.emissiveIntensity = intensity;
      std.needsUpdate = true;
    });
  });
}

export default function NPCs() {
  const arenaW = useUI((s) => s.arenaW);
  const arenaD = useUI((s) => s.arenaD);
  const [gltf, setGltf] = useState<GLTFResultLike | null>(null);
  const [dGltf, setDGltf] = useState<GLTFResultLike | null>(null);
  const [npcs, setNpcs] = useState<NPCInst[]>([]);
  const rngRef = useRef(mulberry32(424242));
  const normRef = useRef({ s: 1, yawOff: 0 });
  const diamRef = useRef<{ s: number; obj: THREE.Group | null }>({ s: 1, obj: null });
  const lastTap = useRef<Map<string, number>>(new Map());
  const npcLights = useRef<(THREE.PointLight | null)[]>([]);

  useEffect(() => {
    if (lite) return;
    let alive = true;
    loadGltfCached(MODEL_URLS.npc)
      .then((g) => {
        if (!alive) return;
        // NPC'ler karanlık kalmasın: dokuyu emissive bağla (kendinden
        // aydınlık, sahnenin geri kalanıyla aynı neon-PBR stili) ve
        // PBR görünümü için pürüzsüzlük ver
        boostMaterials(g.scene, 0.85);
        g.scene.traverse((c) => {
          const m = (c as THREE.Mesh).material as
            | THREE.Material
            | THREE.Material[]
            | undefined;
          if (!m) return;
          (Array.isArray(m) ? m : [m]).forEach((mm) => {
            const std = mm as THREE.MeshStandardMaterial;
            std.roughness = Math.min(std.roughness, 0.55);
            std.envMapIntensity = 1.1;
            std.needsUpdate = true;
          });
        });
        setGltf(g);
      })
      .catch((e) => console.error("npc modeli", e));
    loadGltfCached(MODEL_URLS.diamond)
      .then((g) => {
        if (!alive) return;
        boostMaterials(g.scene, 1.6);
        setDGltf(g);
      })
      .catch((e) => console.error("elmas modeli", e));
    return () => {
      alive = false;
    };
  }, []);

  // NPC modeli yüklendi: ölçekle
  useEffect(() => {
    if (!gltf) return;
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = NPC_H / Math.max(size.y, 0.001);
    normRef.current = { s, yawOff: 0 };
  }, [gltf]);

  // elmas modeli yüklendi: normalize et
  useEffect(() => {
    if (!dGltf) return;
    const box = new THREE.Box3().setFromObject(dGltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    diamRef.current = { s: DIAMOND_H / Math.max(size.y, 0.001), obj: dGltf.scene };
  }, [dGltf]);

  /** NPC fabrikası: model + kafa üstü elmas grubu */
  function makeNPC(x: number, z: number, rng: () => number): NPCInst | null {
    if (!gltf || !dGltf) return null;
    const root = new THREE.Group();
    const model = skeletonClone(gltf.scene) as THREE.Group;
    model.scale.setScalar(normRef.current.s);
    root.add(model);

    const diamond = new THREE.Group();
    const dInner = dGltf.scene.clone(true);
    dInner.scale.setScalar(diamRef.current.s);
    diamond.add(dInner);
    const dLight = new THREE.PointLight("#4df0ff", 0, 12, 2);
    dLight.position.y = 0;
    diamond.add(dLight);
    diamond.position.set(0, NPC_H + 0.45, 0);
    diamond.visible = false;
    root.add(diamond);

    const mixer = gltf.animations.length
      ? new THREE.AnimationMixer(model)
      : null;
    if (mixer) mixer.clipAction(gltf.animations[0]).play();

    return {
      x,
      z,
      alt: ALT_MIN + rng() * (ALT_MAX - ALT_MIN),
      tx: x,
      tz: z,
      talt: ALT_MIN + rng() * (ALT_MAX - ALT_MIN),
      heading: rng() * Math.PI * 2,
      speed: SPEED_MIN,
      wait: 0,
      state: "roam",
      timer: 0,
      spotIdx: -1,
      hasDiamond: false,
      root,
      model,
      diamond,
      mixer,
      yawOff: normRef.current.yawOff,
    };
  }

  // hedef sayıya göre ekle/çıkar
  useEffect(() => {
    if (!gltf || !dGltf) return;
    const want = targetCount(arenaW);
    setNpcs((prev) => {
      if (prev.length === want) return prev;
      if (prev.length > want) return prev.slice(0, want);
      const out = [...prev];
      const { bx, bz } = boundsFor(arenaW, arenaD);
      while (out.length < want) {
        const rng = rngRef.current;
        // oyuncudan ve maden girişinden uzak doğuş
        let x = 0,
          z = 0;
        for (let i = 0; i < 40; i++) {
          x = (rng() * 2 - 1) * (bx - 6);
          z = (rng() * 2 - 1) * (bz - 6);
          if (
            Math.hypot(x - playerState.px, z - playerState.pz) > 26 &&
            Math.hypot(x, z) > 10 &&
            Math.hypot(x - MINE.x, z - MINE.z) > 12 &&
            Math.hypot(x - MINE.portal.x, z - MINE.portal.z) > 8
          )
            break;
        }
        const n = makeNPC(x, z, rng);
        if (n) out.push(n);
      }
      return out;
    });
  }, [gltf, dGltf, arenaW, arenaD]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Boş maden damarını seç (meşgulse diğerine git) */
  function pickWorkSpot(self: NPCInst, list: NPCInst[]): number {
    const used = new Set(
      list.filter((o) => o !== self && o.state === "work").map((o) => o.spotIdx)
    );
    for (let i = 0; i < MINE.workSpots.length; i++) {
      if (!used.has(i)) return i;
    }
    return Math.floor(Math.random() * MINE.workSpots.length);
  }

  /* ---- elmas toplama: sağ tık (masaüstü) / çift dokunuş (mobil) ---- */
  function collectDiamond(n: NPCInst) {
    if (!n.hasDiamond) return;
    const st = useUI.getState();
    // farklı katmandan tıklama yok: NPC mağaradaysa oyuncu da mağarada olmalı
    const nUnderground = n.alt < -5;
    if (nUnderground !== st.mineInside) return;
    n.hasDiamond = false;
    n.diamond.visible = false;
    st.addDiamondPoints(); // +15 puan
    sfxCoin();
    if (st.username) pushScore(st.username, useUI.getState().coins);
    void fetchScores().then((rows) => useUI.getState().setLeaderboard(rows));
  }

  const onNpcPointerDown = (n: NPCInst, e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const now = performance.now();
    // NPC'ye başlayan çift dokunuş patron dash'i tetiklemesin
    npcTapLock.until = now + 460;
    if (e.nativeEvent.pointerType === "mouse") return; // farede yalnızca sağ tık
    const prev = lastTap.current.get(n.root.uuid) || 0;
    lastTap.current.set(n.root.uuid, now);
    if (now - prev < 350) collectDiamond(n);
  };

  const onNpcContextMenu = (n: NPCInst, e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    npcTapLock.until = performance.now() + 460;
    collectDiamond(n);
  };

  const tmp = useRef({ dx: 0, dz: 0, dist: 0 });

  useFrame((state, dtraw) => {
    const dt = Math.min(dtraw, 0.05);
    const t = state.clock.elapsedTime;
    const st = useUI.getState();
    const { bx, bz } = boundsFor(st.arenaW, st.arenaD);

    npcs.forEach((n, i) => {
      n.mixer?.update(dt);
      const moving = n.state === "roam" || n.state === "toMine" || n.state === "leave";

      /* --- durum makinesi --- */
      if (n.state === "roam") {
        const reach = Math.hypot(n.tx - n.x, n.tz - n.z);
        if (n.wait > 0) {
          n.wait -= dt;
          n.speed = damp(n.speed, 0, 3, dt);
          if (n.wait <= 0) {
            if (rngRef.current() < MINE_TRIP_CHANCE) {
              n.state = "toMine";
              n.tx = MINE.portal.x;
              n.tz = MINE.portal.z;
              n.talt = ALT_MIN;
              n.wait = 0;
            } else {
              pickTarget(n, bx, bz, rngRef.current);
            }
          }
        } else if (reach < 3) {
          n.wait = 1 + rngRef.current() * 2.5;
        }
      } else if (n.state === "toMine") {
        const reach = Math.hypot(n.tx - n.x, n.tz - n.z);
        if (reach < 2.4) {
          n.state = "descend";
          n.timer = 0;
          n.speed = 0;
        }
      } else if (n.state === "descend") {
        n.timer += dt;
        const k = Math.min(n.timer / TRANSIT_T, 1);
        n.root.position.y =
          n.alt * (1 - easeIn(k)) + (MINE.caveFloor - 3) * easeIn(k);
        if (k >= 1) {
          // mağarada bir damara yerleş
          n.spotIdx = pickWorkSpot(n, npcs);
          const spot = MINE.workSpots[n.spotIdx];
          const ox = spot.x - MINE.x;
          const oz = spot.z - MINE.z;
          const ol = Math.hypot(ox, oz) || 1;
          n.x = spot.x + (ox / ol) * 1.5;
          n.z = spot.z + (oz / ol) * 1.5;
          n.alt = MINE.caveFloor + 2.4;
          n.heading = Math.atan2(-ox, -oz); // damara (merkeze) baksın
          n.state = "work";
          n.timer = 0;
        }
      } else if (n.state === "work") {
        n.timer += dt;
        if (n.timer >= MINE_WORK_TIME) {
          // 55 sn doldu: dönüş kararı → elmas belirir ve parlar
          n.hasDiamond = true;
          n.diamond.visible = true;
          n.state = "leave";
          n.tx = MINE.exit.x;
          n.tz = MINE.exit.z;
          n.talt = MINE.caveFloor + 2.4;
          n.speed = SPEED_MIN;
        }
      } else if (n.state === "leave") {
        const reach = Math.hypot(n.tx - n.x, n.tz - n.z);
        if (reach < 2.4) {
          n.state = "ascend";
          n.timer = 0;
          // yüzeye portaldan çıkar
          n.x = MINE.portal.x;
          n.z = MINE.portal.z;
        }
      } else if (n.state === "ascend") {
        n.timer += dt;
        const k = Math.min(n.timer / TRANSIT_T, 1);
        const target = ALT_MIN + 0.2;
        n.root.position.y =
          (MINE.caveFloor - 3) * (1 - easeOut(k)) + target * easeOut(k);
        if (k >= 1) {
          n.state = "roam";
          n.alt = target;
          n.wait = 0.6;
        }
      }

      /* --- oyuncudan kaçınma: asla temas etmez --- */
      // 3B mesafe: farklı katmandaysalar (yüzey / mağara) zaten çakışamazlar
      const pdx = n.x - playerState.px;
      const pdz = n.z - playerState.pz;
      const pdy = n.alt - playerState.feetY;
      const pdist = Math.hypot(pdx, pdz, pdy);
      const npcUnderground = n.state === "leave";
      if (
        n.state === "roam" &&
        pdist < FLEE_DIST &&
        st.mineInside === npcUnderground
      ) {
        n.tx = THREE.MathUtils.clamp(
          n.x + (pdx / (pdist || 1)) * 30,
          -bx + 4,
          bx - 4
        );
        n.tz = THREE.MathUtils.clamp(
          n.z + (pdz / (pdist || 1)) * 30,
          -bz + 4,
          bz - 4
        );
        n.wait = 0;
        n.speed = damp(n.speed, 10.5, 4, dt);
      }
      if (pdist < HARD_DIST && pdist > 0.001) {
        // sert itme: temas asla oluşmaz
        const push = ((HARD_DIST - pdist) / HARD_DIST) * dt * 14;
        n.x += (pdx / pdist) * push * 4;
        n.z += (pdz / pdist) * push * 4;
        n.alt += (pdy / pdist) * push * 4;
      }

      /* --- NPC'ler birbirine değmesin --- */
      for (let j = i + 1; j < npcs.length; j++) {
        const o = npcs[j];
        if (n.state === "descend" || n.state === "ascend") continue;
        if (o.state === "descend" || o.state === "ascend") continue;
        const dx = n.x - o.x;
        const dz = n.z - o.z;
        const dy = n.alt - o.alt;
        const d = Math.hypot(dx, dz, dy);
        if (d < NPC_SEP && d > 0.001) {
          const push = ((NPC_SEP - d) / NPC_SEP) * dt * 7;
          n.x += (dx / d) * push;
          n.z += (dz / d) * push;
          n.alt += (dy / d) * push * 0.4;
          o.x -= (dx / d) * push;
          o.z -= (dz / d) * push;
          o.alt -= (dy / d) * push * 0.4;
        }
      }

      /* --- uçuş hareketi (roam/toMine/leave) --- */
      const dx = n.tx - n.x;
      const dz = n.tz - n.z;
      const dist = Math.hypot(dx, dz);
      if (moving && dist > 0.5 && n.wait <= 0) {
        n.heading = dampAngle(n.heading, Math.atan2(dx, dz), 2.6, dt);
        const cruise =
          Math.min(SPEED_MAX, SPEED_MIN + dist * 0.08) *
          (0.85 + 0.15 * Math.sin(t * 2 + i));
        n.speed = damp(n.speed, n.speed > 10 ? 10.5 : cruise, 2.2, dt);
        n.x += Math.sin(n.heading) * n.speed * dt;
        n.z += Math.cos(n.heading) * n.speed * dt;
        n.alt = damp(n.alt, n.talt, 1.5, dt);
      }

      /* --- gövde yerleşimi --- */
      if (n.state === "descend" || n.state === "ascend") {
        // y geçiş animasyonu yukarıda hesaplandı; x/z ve dönüşü uygula
        n.root.position.x = n.x;
        n.root.position.z = n.z;
        n.root.rotation.y = n.heading + n.yawOff;
      } else if (n.state === "work") {
        // damarda çalışma: küçük sallanma, kazı hareketi
        n.root.position.set(
          n.x,
          n.alt + Math.sin(t * 2.2 + i * 1.3) * 0.08,
          n.z
        );
        n.root.rotation.y = n.heading + n.yawOff + Math.sin(t * 1.4 + i) * 0.12;
        n.root.rotation.z = Math.sin(t * 6 + i) * 0.045;
      } else {
        n.root.position.set(
          n.x,
          n.alt + Math.sin(t * 1.8 + i * 2.1) * BOB_AMP,
          n.z
        );
        n.root.rotation.y = n.heading + n.yawOff;
        n.root.rotation.z = Math.sin(t * 1.1 + i) * 0.06; // hafif süzülme bank
      }

      /* --- kafa üstü elmas: döner, parlar --- */
      if (n.diamond.visible) {
        n.diamond.rotation.y += dt * 2.4;
        const pulse = 1 + Math.sin(t * 5 + i) * 0.12;
        n.diamond.scale.setScalar(pulse);
        const light = n.diamond.children[1] as THREE.PointLight;
        if (light) light.intensity = 9 + Math.sin(t * 6 + i) * 5;
      }
      void tmp;
    });

    /* --- NPC aydınlatma havuzu: ışıklar hep mounted (sahnedeki ışık
       sayısı sabit kalır, spawn'da shader yeniden derlemesi olmaz) --- */
    npcLights.current.forEach((l, i) => {
      if (!l) return;
      const n = npcs[i];
      if (!n) {
        l.intensity = 0;
        return;
      }
      l.position.set(n.x, n.alt + 1.7, n.z);
      l.intensity = 14 + Math.sin(t * 3 + i * 2) * 3;
    });
  });

  function pickTarget(
    n: NPCInst,
    bx: number,
    bz: number,
    rng: () => number
  ) {
    n.tx = (rng() * 2 - 1) * (bx - 5);
    n.tz = (rng() * 2 - 1) * (bz - 5);
    n.talt = ALT_MIN + rng() * (ALT_MAX - ALT_MIN);
    n.wait = 0;
  }

  const NPC_LIGHT_COLORS = ["#9fdcff", "#ff9fe0", "#b39aff", "#9fdcff"];

  return (
    <group>
      {npcs.map((n) => (
        <primitive
          key={n.root.uuid}
          object={n.root}
          onPointerDown={(e: ThreeEvent<PointerEvent>) => onNpcPointerDown(n, e)}
          onContextMenu={(e: ThreeEvent<MouseEvent>) => onNpcContextMenu(n, e)}
        />
      ))}
      {/* NPC başına takip eden yumuşak ışık — karanlık görünmeyi önler */}
      {[0, 1, 2, 3].map((i) => (
        <pointLight
          key={`nl${i}`}
          ref={(l) => {
            npcLights.current[i] = l;
          }}
          color={NPC_LIGHT_COLORS[i]}
          intensity={0}
          distance={9}
          decay={2}
        />
      ))}
    </group>
  );
}
