"use client";

import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import {
  MODEL_URLS,
  ARENA_START_W,
  ARENA_START_D,
  boundsFor,
  MINE,
} from "@/lib/arena";
import { useUI } from "@/lib/uiStore";
import { playerState, pointerTravel, buildingList } from "@/lib/gameState";
import { sfxBoxOpen, sfxCoin } from "@/lib/sfx";
import { pushScore, fetchScores } from "@/lib/scores";

/* ---------- tipler ---------- */
type Building = {
  id: number;
  x: number;
  z: number;
  rotY: number;
  s: number;
  obj: THREE.Group; // bina klonu
};

type BoxState = "fall" | "rest" | "settle" | "base" | "open";
type LuckBox = {
  id: number;
  bid: number;
  slot: number;
  state: BoxState;
  t: number;
  baseY: number; // yerel dinlenme y
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  obj: THREE.Group; // küp klonu
};

type Burst = { id: number; x: number; y: number; z: number; t0: number };
type CoinBurst = {
  id: number;
  x: number;
  y: number;
  z: number;
  t0: number;
  seeds: number[];
};

/* ---------- sabitler ---------- */
const ROOF_Y = 11.8; // Asi_archi üst yüksekliği (native)
const SLOTS: [number, number][] = [
  [-2.2, 0.6],
  [2.2, -0.5],
];
const REST_LIFT = 1.6; // çatı üstü süzülme (yerel)
const BASE_R = 9.6; // binanın dibinde durma yarıçapı (yerel, çarpışma dışı)
const BASE_Y = 2.5; // oyuncunun erişebileceği süzülme yüksekliği (yerel)
const REST_T = 1.4; // çatıda bekleme
const SETTLE_T = 2.6; // çatından dibe inme süresi
const CUBE_S = 0.62; // dünya ölçeğinde kutu boyu
const FALL_T = 1.4;
const OPEN_T = 0.6;
const COLLECT_DIST = 5.5; // kutu dibinde tıklama menzili
const PI2 = Math.PI * 2;

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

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

function findSpot(
  rng: () => number,
  bx: number,
  bz: number,
  existing: { x: number; z: number }[],
  ring?: { bx: number; bz: number }
): { x: number; z: number } | null {
  for (let i = 0; i < 300; i++) {
    const x = (rng() * 2 - 1) * (bx - 12);
    const z = (rng() * 2 - 1) * (bz - 10);
    if (Math.hypot(x, z) < 18) continue; // doğuş padı boş kalsın
    if (Math.hypot(x - MINE.x, z - MINE.z) < 17) continue; // maden girişi boş kalsın
    if (existing.some((b) => Math.hypot(b.x - x, b.z - z) < 22)) continue;
    if (ring && Math.abs(x) < ring.bx - 10 && Math.abs(z) < ring.bz - 8)
      continue; // sadece genişleyen halkaya
    return { x, z };
  }
  return null;
}

/* ---------- açılış ışıltısı + flaş ---------- */
function BurstFX({ b }: { b: Burst }) {
  const light = useRef<THREE.PointLight>(null!);
  useFrame((state) => {
    if (!light.current) return;
    const age = state.clock.elapsedTime - b.t0;
    light.current.intensity = Math.max(0, 60 * (1 - age / 0.5));
  });
  return (
    <group position={[b.x, b.y, b.z]}>
      <Sparkles
        count={42}
        scale={[2.6, 2.6, 2.6]}
        size={4.5}
        speed={1.6}
        color="#ffd34d"
      />
      <pointLight ref={light} color="#ffd34d" intensity={50} distance={12} decay={2} />
    </group>
  );
}

/* ---------- coin patlaması ---------- */
const COIN_GEO = new THREE.CylinderGeometry(0.17, 0.17, 0.045, 14);
const COIN_MAT = new THREE.MeshStandardMaterial({
  color: "#ffc93c",
  emissive: "#ffaa00",
  emissiveIntensity: 1.6,
  roughness: 0.3,
  metalness: 0.8,
});

function CoinFX({ c }: { c: CoinBurst }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    const age = state.clock.elapsedTime - c.t0;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const s = c.seeds[i];
      const ang = (i / 8) * PI2 + s * 0.9;
      const spd = 2.0 + s * 1.2;
      const k = Math.max(0, age);
      m.position.set(
        c.x + Math.cos(ang) * spd * k,
        c.y + (3.4 + s * 1.6) * k - 5.2 * k * k,
        c.z + Math.sin(ang) * spd * k
      );
      m.rotation.z += 0.2;
      m.rotation.x += 0.14;
      const sc = Math.max(0.001, 1 - age / 1.15);
      m.scale.setScalar(sc);
    });
  });
  return (
    <group>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          geometry={COIN_GEO}
          material={COIN_MAT}
          position={[c.x, c.y, c.z]}
        />
      ))}
    </group>
  );
}

/* ================= ana bileşen ================= */
export default function Buildings() {
  const [bGltf, setBGltf] = useState<GLTFResultLike | null>(null);
  const [cGltf, setCGltf] = useState<GLTFResultLike | null>(null);
  const [, forceRender] = useReducer((x: number) => x + 1, 0);

  const [buildings, setBuildings] = useState<Building[]>([]);
  const boxesRef = useRef<LuckBox[]>([]);
  const burstsRef = useRef<Burst[]>([]);
  const coinsRef = useRef<CoinBurst[]>([]);
  const idRef = useRef(1);
  const spawnTimer = useRef(0);
  const lastBounds = useRef({ w: ARENA_START_W, d: ARENA_START_D });
  const rngRef = useRef(mulberry32(777001));

  const boxEvery = useMemo(() => {
    if (typeof window === "undefined") return 50;
    const p = new URLSearchParams(window.location.search).get("boxEvery");
    const n = Number(p);
    return n >= 2 ? n : 50;
  }, []);

  // modeller (önbellekten)
  useEffect(() => {
    let alive = true;
    loadGltfCached(MODEL_URLS.building)
      .then((g) => alive && setBGltf(g))
      .catch((e) => console.error("bina modeli", e));
    loadGltfCached(MODEL_URLS.cube)
      .then((g) => alive && setCGltf(g))
      .catch((e) => console.error("kutu modeli", e));
    return () => {
      alive = false;
    };
  }, []);

  // başlangıç binaları
  useEffect(() => {
    if (!bGltf || bGltf.scene.children.length === 0) return;
    if (buildings.length > 0) return;
    const rng = rngRef.current;
    const { bx, bz } = boundsFor(ARENA_START_W, ARENA_START_D);
    const out: Building[] = [];
    for (let i = 0; i < 6; i++) {
      const spot = findSpot(rng, bx, bz, out);
      if (!spot) continue;
      const s = 0.9 + rng() * 0.25;
      const obj = bGltf.scene.clone(true);
      obj.position.set(spot.x, 0, spot.z);
      obj.rotation.y = rng() * PI2;
      obj.scale.setScalar(s);
      obj.userData.buildingId = idRef.current;
      out.push({
        id: idRef.current++,
        x: spot.x,
        z: spot.z,
        rotY: obj.rotation.y,
        s,
        obj,
      });
    }
    setBuildings(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bGltf]);

  // çarpışma listesini güncelle
  useEffect(() => {
    buildingList.items = buildings.map((b) => ({
      x: b.x,
      z: b.z,
      r: 7.4 * b.s,
    }));
  }, [buildings]);

  /* ---- kutu yerleştirme (her 50 sn) ---- */
  const spawnBox = () => {
    const cubeBase = cGltf?.scene;
    if (!cubeBase) return;
    const st = useUI.getState();
    // kapasitesi olan binalar (en fazla 2)
    const counts = new Map<number, number>();
    boxesRef.current.forEach((b) =>
      counts.set(b.bid, (counts.get(b.bid) || 0) + 1)
    );
    const candidates = buildings.filter(
      (b) => (counts.get(b.id) || 0) < 2
    );
    if (candidates.length === 0) return;
    const b = candidates[Math.floor(Math.random() * candidates.length)];
    const used = new Set(
      boxesRef.current.filter((x) => x.bid === b.id).map((x) => x.slot)
    );
    const slot = [0, 1].find((s) => !used.has(s));
    if (slot === undefined) return;
    const obj = cubeBase.clone(true);
    obj.scale.setScalar(CUBE_S / b.s);
    obj.userData.boxId = idRef.current;
    const [sx, sz] = SLOTS[slot];
    obj.position.set(sx, ROOF_Y + 24, sz);
    // dibe iniş hedefi: binanın dışında, oyuncunun erişebileceği halka
    const ang = b.rotY + slot * Math.PI + 0.7;
    boxesRef.current.push({
      id: idRef.current++,
      bid: b.id,
      slot,
      state: "fall",
      t: 0,
      baseY: ROOF_Y + REST_LIFT,
      fromX: sx,
      fromZ: sz,
      toX: Math.sin(ang) * (BASE_R / b.s),
      toZ: Math.cos(ang) * (BASE_R / b.s),
      obj,
    });
    b.obj.add(obj);
    forceRender();
  };

  /* ---- kutu toplandıktan sonra: coin + zemin büyüme + yeni bina ---- */
  const finalizeCollect = (box: LuckBox) => {
    const b = buildings.find((x) => x.id === box.bid);
    if (b) b.obj.remove(box.obj);
    boxesRef.current = boxesRef.current.filter((x) => x.id !== box.id);

    const st = useUI.getState();
    const coins = st.collectBox(); // +10 coin + zemin büyüme
    if (st.username) pushScore(st.username, coins);
    void fetchScores().then((rows) => useUI.getState().setLeaderboard(rows));

    // genişleyen halkaya yeni bina ekle
    const prev = lastBounds.current;
    const old = boundsFor(prev.w, prev.d);
    const nowB = boundsFor(st.arenaW, st.arenaD);
    lastBounds.current = { w: st.arenaW, d: st.arenaD };
    const rng = rngRef.current;
    const spot = findSpot(rng, nowB.bx, nowB.bz, buildings, {
      bx: old.bx,
      bz: old.bz,
    });
    if (spot && bGltf) {
      const s = 0.9 + rng() * 0.25;
      const obj = bGltf.scene.clone(true);
      obj.position.set(spot.x, 0, spot.z);
      obj.rotation.y = rng() * PI2;
      obj.scale.setScalar(s);
      setBuildings((prevB) => [
        ...prevB,
        {
          id: idRef.current++,
          x: spot.x,
          z: spot.z,
          rotY: obj.rotation.y,
          s,
          obj,
        },
      ]);
    }
    forceRender();
  };

  /* ---- tıklama: yanına gel + tıkla ---- */
  const openBox = (box: LuckBox, wp: THREE.Vector3) => {
    box.state = "open";
    box.t = 0;
    sfxBoxOpen();
    sfxCoin();
    const burstId = idRef.current++;
    burstsRef.current.push({
      id: burstId,
      x: wp.x,
      y: wp.y,
      z: wp.z,
      t0: clockRef.current,
    });
    coinsRef.current.push({
      id: burstId,
      x: wp.x,
      y: wp.y,
      z: wp.z,
      t0: clockRef.current,
      seeds: Array.from({ length: 8 }, () => Math.random()),
    });
    forceRender();
    setTimeout(() => {
      burstsRef.current = burstsRef.current.filter((x) => x.id !== burstId);
      coinsRef.current = coinsRef.current.filter((x) => x.id !== burstId);
      forceRender();
    }, 1200);
  };

  const handleClick = (e: { stopPropagation: () => void; object: THREE.Object3D }) => {
    e.stopPropagation();
    if (pointerTravel.last > 14) return; // sürükleme, tıklama değil
    let o: THREE.Object3D | null = e.object;
    while (o && o.userData.boxId === undefined) o = o.parent;
    if (!o) return; // binanın kendisine tıklandı
    const id = o.userData.boxId as number;
    const box = boxesRef.current.find((x) => x.id === id);
    if (!box || (box.state !== "base" && box.state !== "rest")) return;
    // oyuncu kutunun yanına gelmiş olmalı
    const wp = new THREE.Vector3();
    box.obj.getWorldPosition(wp);
    const d = Math.hypot(playerState.px - wp.x, playerState.pz - wp.z);
    if (d > COLLECT_DIST) return;
    openBox(box, wp);
  };

  /* ---- kare döngüsü: düşme, süzülme, açılma, 2 kutu sınırı ---- */
  const clockRef = useRef(0);
  const fast =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("fast");
  useFrame((state, dtraw) => {
    const dt = Math.min(dtraw, fast ? 0.3 : 0.05);
    const t = state.clock.elapsedTime;
    clockRef.current = t;

    // dev hata ayıklama kancası
    (window as unknown as { __buildings: object }).__buildings = {
      n: buildings.length,
      cubeReady: !!cGltf,
      timer: Math.round(spawnTimer.current * 10) / 10,
      every: boxEvery,
      boxes: boxesRef.current.map((b) => `${b.bid}/${b.state}`),
      boxPos: boxesRef.current.map((b) => {
        const wp = new THREE.Vector3();
        b.obj.getWorldPosition(wp);
        return [
          Math.round(wp.x * 10) / 10,
          Math.round(wp.y * 10) / 10,
          Math.round(wp.z * 10) / 10,
        ];
      }),
      coins: useUI.getState().coins,
      arenaW: Math.round(useUI.getState().arenaW),
    };

    // dev kancaları: ışınlanma + en yakın kutuyu aç (test)
    const w = window as unknown as {
      __collectNearest?: () => void;
    };
    if (!w.__collectNearest) {
      w.__collectNearest = () => {
        let best: LuckBox | null = null;
        let bestWp = new THREE.Vector3();
        boxesRef.current.forEach((b) => {
          if (b.state !== "base" && b.state !== "rest") return;
          const wp = new THREE.Vector3();
          b.obj.getWorldPosition(wp);
          if (!best) {
            best = b;
            bestWp = wp;
          }
        });
        if (best) openBox(best, bestWp);
      };
    }

    // 50 sn'de bir kutu yerleşir
    spawnTimer.current += dt;
    if (spawnTimer.current >= boxEvery) {
      spawnTimer.current = 0;
      spawnBox();
    }

    let structural = false;
    boxesRef.current.forEach((box) => {
      box.t += dt;
      if (box.state === "fall") {
        const k = Math.min(box.t / FALL_T, 1);
        const e = easeOutCubic(k);
        box.obj.position.y = ROOF_Y + 24 - (24 - REST_LIFT) * e;
        box.obj.rotation.y += dt * (2.5 - 2 * e);
        if (k >= 1) {
          box.state = "rest";
          box.t = 0;
          structural = true;
        }
      } else if (box.state === "rest") {
        box.obj.position.y =
          box.baseY + Math.sin(t * 2.1 + box.id * 1.7) * 0.16;
        box.obj.rotation.y += dt * 0.9;
        box.obj.rotation.x = Math.sin(t * 1.3 + box.id) * 0.12;
        if (box.t >= REST_T) {
          box.state = "settle";
          box.t = 0;
          box.fromX = box.obj.position.x;
          box.fromZ = box.obj.position.z;
          structural = true;
        }
      } else if (box.state === "settle") {
        // çatından binanın dibine süzül
        const k = Math.min(box.t / SETTLE_T, 1);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        box.obj.position.x = box.fromX + (box.toX - box.fromX) * e;
        box.obj.position.z = box.fromZ + (box.toZ - box.fromZ) * e;
        box.obj.position.y =
          box.baseY + (BASE_Y / 1 - box.baseY) * e + Math.sin(t * 2) * 0.1;
        box.obj.rotation.y += dt * 1.4;
        if (k >= 1) {
          box.state = "base";
          box.t = 0;
          structural = true;
        }
      } else if (box.state === "base") {
        // binanın dibinde süzülerek bekler — tıklanabilir
        box.obj.position.y = BASE_Y + Math.sin(t * 1.9 + box.id * 1.3) * 0.22;
        box.obj.rotation.y += dt * 0.8;
        box.obj.rotation.x = Math.sin(t * 1.1 + box.id) * 0.1;
      } else if (box.state === "open") {
        const k = Math.min(box.t / OPEN_T, 1);
        const e = easeOutCubic(k);
        box.obj.position.y = box.obj.position.y + dt * 3.2;
        box.obj.rotation.y += dt * 15;
        const sc = CUBE_S * (1 + 1.35 * e);
        const bs = buildings.find((x) => x.id === box.bid)?.s || 1;
        box.obj.scale.setScalar(sc / bs);
        if (k >= 1) {
          finalizeCollect(box);
          structural = true;
        }
      }
    });

    // bina başına en fazla 2 kutu: fazlasını sil (sadece o bina için)
    const byBuilding = new Map<number, LuckBox[]>();
    boxesRef.current.forEach((b) => {
      const arr = byBuilding.get(b.bid) || [];
      arr.push(b);
      byBuilding.set(b.bid, arr);
    });
    byBuilding.forEach((arr) => {
      if (arr.length > 2) {
        const extra = arr.slice(2);
        extra.forEach((x) => {
          const b = buildings.find((bb) => bb.id === x.bid);
          if (b) b.obj.remove(x.obj);
        });
        const ids = new Set(extra.map((x) => x.id));
        boxesRef.current = boxesRef.current.filter((x) => !ids.has(x.id));
        structural = true;
      }
    });

    if (structural) forceRender();
  });

  return (
    <group>
      {buildings.map((b) => (
        <primitive key={b.id} object={b.obj} onClick={handleClick} />
      ))}
      {burstsRef.current.map((b) => (
        <BurstFX key={`fx${b.id}`} b={b} />
      ))}
      {coinsRef.current.map((c) => (
        <CoinFX key={`cx${c.id}`} c={c} />
      ))}
    </group>
  );
}
