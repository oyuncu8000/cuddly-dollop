"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ARENA_START_W, ARENA_START_D, boundsFor, MINE } from "@/lib/arena";
import { useUI } from "@/lib/uiStore";

/* ---------- deterministik rastgelelik ---------- */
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

/* ---------- basit 3B değer gürültüsü ---------- */
function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}
function smooth(t: number) {
  return t * t * (3 - 2 * t);
}
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const xf = smooth(x - xi),
    yf = smooth(y - yi),
    zf = smooth(z - zi);
  let v = 0;
  let c = 0;
  for (let dx = 0; dx <= 1; dx++)
    for (let dy = 0; dy <= 1; dy++)
      for (let dz = 0; dz <= 1; dz++) {
        const w =
          (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
        v += w * hash3(xi + dx, yi + dy, zi + dz);
        c += w;
      }
  return v / c;
}
function fbm(x: number, y: number, z: number, oct = 3) {
  let v = 0,
    amp = 0.55,
    f = 1,
    tot = 0;
  for (let i = 0; i < oct; i++) {
    v += amp * vnoise(x * f, y * f, z * f);
    tot += amp;
    amp *= 0.5;
    f *= 2.15;
  }
  return v / tot;
}

/* ---------- kaya geometrisi üretici ---------- */
function makeRock(
  seed: number,
  detail: number,
  amp: number,
  freq: number,
  crater: number,
  flatten: number
): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ox = rng() * 40,
    oy = rng() * 40,
    oz = rng() * 40;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = fbm(v.x * freq + ox, v.y * freq + oy, v.z * freq + oz, 3);
    const n2 = fbm(
      v.x * freq * 3.1 + ox,
      v.y * freq * 3.1 + oy,
      v.z * freq * 3.1 + oz,
      2
    );
    let d = 1 + (n1 - 0.5) * 2 * amp + (n2 - 0.5) * 2 * crater;
    if (crater > 0) {
      const c = vnoise(
        v.x * freq * 6 + ox,
        v.y * freq * 6 + oy,
        v.z * freq * 6 + oz
      );
      if (c > 0.68) d -= (c - 0.68) * 2.2 * crater;
    }
    v.multiplyScalar(d);
    v.y *= 1 - flatten;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- yerleşim ---------- */
type TF = {
  x: number;
  z: number;
  y: number;
  s: number;
  rotY: number;
  rotZ: number;
  c: THREE.Color;
};

const PI2 = Math.PI * 2;

function genTF(
  rng: () => number,
  x: number,
  z: number,
  sMin: number,
  sMax: number,
  sink: number
): TF {
  const s = sMin + rng() * (sMax - sMin);
  const col = new THREE.Color().setHSL(
    0.68 + rng() * 0.08,
    0.18 + rng() * 0.14,
    0.035 + rng() * 0.035
  );
  return {
    x,
    z,
    y: -s * sink,
    s,
    rotY: rng() * PI2,
    rotZ: (rng() - 0.5) * 0.5,
    c: col,
  };
}

function place(
  rng: () => number,
  count: number,
  sMin: number,
  sMax: number,
  minGap: number,
  placed: THREE.Vector2[],
  sink: number,
  bx: number,
  bz: number
): TF[] {
  const out: TF[] = [];
  let tries = 0;
  while (out.length < count && tries < count * 60) {
    tries++;
    const x = (rng() * 2 - 1) * (bx - 1.5);
    const z = (rng() * 2 - 1) * (bz - 1.5);
    if (Math.hypot(x, z) < 9) continue; // doğuş padı boş kalsın
    if (Math.hypot(x - MINE.x, z - MINE.z) < 15) continue; // maden girişi açık kalsın
    const p = new THREE.Vector2(x, z);
    if (placed.some((q) => q.distanceTo(p) < minGap)) continue;
    placed.push(p);
    out.push(genTF(rng, x, z, sMin, sMax, sink));
  }
  return out;
}

/** Zemin büyüyünce eski alan ile yeni alan arasındaki halkaya kaya ekle */
function placeRing(
  rng: () => number,
  count: number,
  sMin: number,
  sMax: number,
  minGap: number,
  placed: THREE.Vector2[],
  sink: number,
  oldBx: number,
  oldBz: number,
  newBx: number,
  newBz: number
): TF[] {
  const out: TF[] = [];
  let tries = 0;
  while (out.length < count && tries < count * 50) {
    tries++;
    const x = (rng() * 2 - 1) * (newBx - 1.5);
    const z = (rng() * 2 - 1) * (newBz - 1.5);
    // eski dikdörtgenin içindeyse atla (halka bölgesi)
    if (Math.abs(x) < oldBx - 2 && Math.abs(z) < oldBz - 2) continue;
    if (Math.hypot(x - MINE.x, z - MINE.z) < 15) continue; // maden girişi açık kalsın
    const p = new THREE.Vector2(x, z);
    if (placed.some((q) => q.distanceTo(p) < minGap)) continue;
    placed.push(p);
    out.push(genTF(rng, x, z, sMin, sMax, sink));
  }
  return out;
}

function splitN(items: TF[], n: number): TF[][] {
  const out: TF[][] = Array.from({ length: n }, () => []);
  items.forEach((t, i) => out[i % n].push(t));
  return out;
}

function Instances({
  geo,
  mat,
  items,
  ikey,
}: {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  items: TF[];
  ikey: string;
}) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const m = ref.current;
    items.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, t.rotZ);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, t.c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh
      key={ikey}
      ref={ref}
      args={[geo, mat, Math.max(1, items.length)]}
      frustumCulled={false}
    />
  );
}

type Splits = { big: TF[][]; mid: TF[][]; stone: TF[][] };

export default function Rocks() {
  const geos = useMemo(
    () => ({
      bigGeos: [0, 1, 2].map((i) => makeRock(101 + i * 7, 2, 0.34, 1.15, 0.05, 0.22)),
      midGeos: [0, 1].map((i) => makeRock(201 + i * 13, 1, 0.42, 1.5, 0.06, 0.18)),
      stoneGeos: [0, 1].map((i) => makeRock(301 + i * 17, 1, 0.24, 2.6, 0.16, 0.12)),
    }),
    []
  );

  const placedRef = useRef<THREE.Vector2[]>([]);
  const rngRef = useRef(mulberry32(20261227));
  const [splits, setSplits] = useState<Splits>(() => {
    const rng = rngRef.current;
    const { bx, bz } = boundsFor(ARENA_START_W, ARENA_START_D);
    const placed = placedRef.current;
    // azaltılmış kaya sayısı — zemin boş ve temiz dursun
    const big = place(rng, 9, 1.7, 4.2, 6.5, placed, 0.22, bx, bz);
    const mid = place(rng, 10, 0.8, 1.6, 4.2, placed, 0.24, bx, bz);
    const stones = place(rng, 52, 0.22, 0.85, 1.6, placed, 0.3, bx, bz);
    return {
      big: splitN(big, 3),
      mid: splitN(mid, 2),
      stone: splitN(stones, 2),
    };
  });

  const arenaW = useUI((s) => s.arenaW);
  const arenaD = useUI((s) => s.arenaD);
  const lastRef = useRef({ w: ARENA_START_W, d: ARENA_START_D });
  useEffect(() => {
    const last = lastRef.current;
    if (arenaW <= last.w + 0.01) return;
    lastRef.current = { w: arenaW, d: arenaD };
    const rng = rngRef.current;
    const old = boundsFor(last.w, last.d);
    const nowB = boundsFor(arenaW, arenaD);
    const placed = placedRef.current;
    setSplits((prev) => {
      const big = placeRing(
        rng, 2, 1.7, 3.4, 6.5, placed, 0.22, old.bx, old.bz, nowB.bx, nowB.bz
      );
      const mid = placeRing(
        rng, 2, 0.8, 1.6, 4.2, placed, 0.24, old.bx, old.bz, nowB.bx, nowB.bz
      );
      const stones = placeRing(
        rng, 11, 0.22, 0.85, 1.6, placed, 0.3, old.bx, old.bz, nowB.bx, nowB.bz
      );
      return {
        big: prev.big.map((arr, i) => [...arr, ...splitN(big, 3)[i]]),
        mid: prev.mid.map((arr, i) => [...arr, ...splitN(mid, 2)[i]]),
        stone: prev.stone.map((arr, i) => [...arr, ...splitN(stones, 2)[i]]),
      };
    });
  }, [arenaW, arenaD]);

  const bigMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#0e0e14",
        roughness: 0.52,
        metalness: 0.42,
        flatShading: true,
      }),
    []
  );
  const stoneMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#15151c",
        roughness: 0.72,
        metalness: 0.28,
        flatShading: true,
      }),
    []
  );

  const counts = `${splits.big.flat().length}-${splits.mid.flat().length}-${splits.stone.flat().length}`;

  return (
    <group key={counts}>
      {geos.bigGeos.map((g, i) => (
        <Instances
          key={`b${i}`}
          geo={g}
          mat={bigMat}
          items={splits.big[i]}
          ikey={`b${i}-${splits.big[i].length}`}
        />
      ))}
      {geos.midGeos.map((g, i) => (
        <Instances
          key={`m${i}`}
          geo={g}
          mat={bigMat}
          items={splits.mid[i]}
          ikey={`m${i}-${splits.mid[i].length}`}
        />
      ))}
      {geos.stoneGeos.map((g, i) => (
        <Instances
          key={`s${i}`}
          geo={g}
          mat={stoneMat}
          items={splits.stone[i]}
          ikey={`s${i}-${splits.stone[i].length}`}
        />
      ))}
    </group>
  );
}
