"use client";

import React, { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import {
  MODEL_URLS,
  ARENA_START_W,
  ARENA_MAX_W,
  boundsFor,
} from "@/lib/arena";
import { useUI } from "@/lib/uiStore";
import { playerState } from "@/lib/gameState";

const lite =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("lite");

/* NPC uçuş sabitleri */
const NPC_H = 2.1; // dünya yüksekliği
const ALT_MIN = 13; // bina yüksekliği (11.8) üstünde dolaşırlar
const ALT_MAX = 18;
const SPEED_MIN = 5.5;
const SPEED_MAX = 9;
const AVOID_DIST = 11; // oyuncuya bu kadar yaklaşınca kaçınır

const damp = THREE.MathUtils.damp;
const dampAngle = (cur: number, target: number, lambda: number, dt: number) => {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-lambda * dt));
};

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
  obj: THREE.Group;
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

export default function NPCs() {
  const arenaW = useUI((s) => s.arenaW);
  const arenaD = useUI((s) => s.arenaD);
  const [gltf, setGltf] = useState<GLTFResultLike | null>(null);
  const [npcs, setNpcs] = useState<NPCInst[]>([]);
  const rngRef = useRef(mulberry32(424242));
  const normRef = useRef({ s: 1, oy: 0, yawOff: 0 });

  useEffect(() => {
    if (lite) return;
    let alive = true;
    loadGltfCached(MODEL_URLS.npc)
      .then((g) => alive && setGltf(g))
      .catch((e) => console.error("npc modeli", e));
    return () => {
      alive = false;
    };
  }, []);

  // model yüklendi: ölçekle, ayakları grup orijinine getir
  useEffect(() => {
    if (!gltf) return;
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);
    const s = NPC_H / Math.max(size.y, 0.001);
    normRef.current = { s, oy: box.min.y, yawOff: 0 };
    void center;
  }, [gltf]);

  // hedef sayıya göre ekle/çıkar
  useEffect(() => {
    if (!gltf) return;
    const want = targetCount(arenaW);
    setNpcs((prev) => {
      if (prev.length === want) return prev;
      if (prev.length > want) return prev.slice(0, want);
      const out = [...prev];
      const { bx, bz } = boundsFor(arenaW, arenaD);
      while (out.length < want) {
        const rng = rngRef.current;
        // oyuncudan uzak doğuş
        let x = 0,
          z = 0;
        for (let i = 0; i < 40; i++) {
          x = (rng() * 2 - 1) * (bx - 6);
          z = (rng() * 2 - 1) * (bz - 6);
          if (
            Math.hypot(x - playerState.px, z - playerState.pz) > 26 &&
            Math.hypot(x, z) > 10
          )
            break;
        }
        const obj = skeletonClone(gltf.scene) as THREE.Group;
        obj.scale.setScalar(normRef.current.s);
        const mixer = gltf.animations.length
          ? new THREE.AnimationMixer(obj)
          : null;
        if (mixer) mixer.clipAction(gltf.animations[0]).play();
        out.push({
          x,
          z,
          alt: ALT_MIN + rng() * (ALT_MAX - ALT_MIN),
          tx: x,
          tz: z,
          talt: ALT_MIN + rng() * (ALT_MAX - ALT_MIN),
          heading: rng() * Math.PI * 2,
          speed: SPEED_MIN,
          wait: 0,
          obj,
          mixer,
          yawOff: normRef.current.yawOff,
        });
      }
      return out;
    });
  }, [gltf, arenaW, arenaD]);

  const tmp = useRef({ dx: 0, dz: 0, dist: 0 });

  useFrame((state, dtraw) => {
    const dt = Math.min(dtraw, 0.05);
    const t = state.clock.elapsedTime;
    const { bx, bz } = boundsFor(
      useUI.getState().arenaW,
      useUI.getState().arenaD
    );

    npcs.forEach((n, i) => {
      n.mixer?.update(dt);

      // hedefe varınca ya da bekleyince yeni hedef seç
      const reach = Math.hypot(n.tx - n.x, n.tz - n.z);
      if (n.wait > 0) {
        n.wait -= dt;
        n.speed = damp(n.speed, 0, 3, dt);
        if (n.wait <= 0) pickTarget(n, bx, bz, rngRef.current);
      } else if (reach < 3) {
        n.wait = 1 + rngRef.current() * 2.5;
      }

      // oyuncudan kaçınma: asla temas etmez
      const pdx = n.x - playerState.px;
      const pdz = n.z - playerState.pz;
      const pdist = Math.hypot(pdx, pdz);
      if (pdist < AVOID_DIST) {
        // oyuncudan uzağa hedef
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
        n.speed = damp(n.speed, 11, 4, dt);
      }

      // yönü hedefe çevir, uçarak ilerle
      const dx = n.tx - n.x;
      const dz = n.tz - n.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5 && n.wait <= 0) {
        n.heading = dampAngle(n.heading, Math.atan2(dx, dz), 2.6, dt);
        const cruise =
          Math.min(SPEED_MAX, SPEED_MIN + dist * 0.08) *
          (0.85 + 0.15 * Math.sin(t * 2 + i));
        n.speed = damp(n.speed, n.speed > 10 ? 11 : cruise, 2.2, dt);
        n.x += Math.sin(n.heading) * n.speed * dt;
        n.z += Math.cos(n.heading) * n.speed * dt;
        n.alt = damp(n.alt, n.talt, 1.5, dt);
      }

      n.obj.position.set(
        n.x,
        n.alt + Math.sin(t * 1.8 + i * 2.1) * 0.5,
        n.z
      );
      n.obj.rotation.y = n.heading + n.yawOff;
      n.obj.rotation.z = Math.sin(t * 1.1 + i) * 0.06; // hafif süzülme bank
      void tmp;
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

  return (
    <group>
      {npcs.map((n) => (
        <primitive key={n.obj.uuid} object={n.obj} />
      ))}
    </group>
  );
}
