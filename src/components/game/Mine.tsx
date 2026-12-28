"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import { MODEL_URLS, MINE } from "@/lib/arena";
import { useUI } from "@/lib/uiStore";
import { playerState, enterMine, exitMine } from "@/lib/gameState";

/* ---------- yardımcılar ---------- */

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

function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Malzemeleri kendi dokusuyla kendinden aydınlık yap (neon stil) */
function boostMaterials(o: THREE.Object3D | null, intensity = 0.9) {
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
        std.emissiveIntensity = intensity;
      }
      std.needsUpdate = true;
    });
  });
}

/** Canvas'tan neon tabela sprite'ı */
function makeLabelSprite(text: string, color: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 512, 128);
  g.font = "bold 64px 'Courier New', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = color;
  g.shadowBlur = 26;
  g.fillStyle = "#ffffff";
  g.fillText(text, 256, 66);
  g.fillStyle = color;
  g.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    })
  );
  spr.scale.set(7.5, 1.9, 1);
  return spr;
}

function makeGlowTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 126);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- kristal damarları ---------- */
type Crystal = {
  x: number;
  z: number;
  r: number;
  tilt: number;
  rotY: number;
  c: number; // palet indeksi
};

const CRYSTAL_PALETTE = ["#35f2ff", "#ff4fe0", "#8a5cff", "#4df0ff"];

function genCrystals(): Crystal[] {
  const rng = mulberry32(90210);
  const out: Crystal[] = [];
  let guard = 0;
  while (out.length < 16 && guard < 400) {
    guard++;
    const a = rng() * Math.PI * 2;
    const r = 6 + rng() * 13;
    const x = MINE.x + Math.sin(a) * r;
    const z = MINE.z + Math.cos(a) * r;
    // iniş noktası, çıkış portalı ve damar noktaları açık kalsın
    if (Math.hypot(x - MINE.x, z - MINE.z) < 4.5) continue;
    if (Math.hypot(x - MINE.exit.x, z - MINE.exit.z) < 5) continue;
    if (MINE.workSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) continue;
    out.push({
      x,
      z,
      r: 0.55 + rng() * 1.15,
      tilt: (rng() - 0.5) * 0.5,
      rotY: rng() * Math.PI * 2,
      c: Math.floor(rng() * CRYSTAL_PALETTE.length),
    });
  }
  return out;
}

type Stal = {
  x: number;
  z: number;
  r: number;
  h: number;
  rotY: number;
};

function genStalagmites(): Stal[] {
  const rng = mulberry32(5150);
  const out: Stal[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rng() * 0.5;
    const r = 17 + rng() * 6;
    out.push({
      x: MINE.x + Math.sin(a) * r,
      z: MINE.z + Math.cos(a) * r,
      r: 0.7 + rng() * 0.8,
      h: 2.2 + rng() * 4.2,
      rotY: rng() * Math.PI * 2,
    });
  }
  return out;
}

/* ================= ana bileşen ================= */
export default function Mine() {
  const [island, setIsland] = useState<THREE.Group | null>(null);
  const [decor, setDecor] = useState<THREE.Group | null>(null);
  const [portalObj, setPortalObj] = useState<THREE.Group | null>(null);

  const exitRing = useRef<THREE.Mesh>(null!);
  const exitGlow = useRef<THREE.Mesh>(null!);
  const portalLight = useRef<THREE.PointLight>(null!);
  const stalRef = useRef<THREE.InstancedMesh>(null!);

  const crystals = useMemo(genCrystals, []);
  const stals = useMemo(genStalagmites, []);
  const glowTex = useMemo(
    () => makeGlowTexture("rgba(90, 120, 255, 0.5)"),
    []
  );
  const enterLabel = useMemo(() => makeLabelSprite("MADEN", "#b98cff"), []);
  const exitLabel = useMemo(() => makeLabelSprite("ÇIKIŞ", "#ff8fe0"), []);

  // paylaşılan malzemeler (draw call / program sayısını düşük tutar)
  const crystalMats = useMemo(
    () =>
      CRYSTAL_PALETTE.map(
        (c) =>
          new THREE.MeshStandardMaterial({
            color: c,
            emissive: c,
            emissiveIntensity: 1.6,
            roughness: 0.25,
            metalness: 0.1,
            flatShading: true,
          })
      ),
    []
  );
  const ringMats = useMemo(
    () => [
      new THREE.MeshStandardMaterial({
        color: "#35f2ff",
        emissive: "#35f2ff",
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        color: "#ff4fe0",
        emissive: "#ff4fe0",
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    ],
    []
  );
  const stalGeo = useMemo(() => new THREE.ConeGeometry(1, 1, 6), []);
  const stalMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#161226",
        roughness: 0.9,
        metalness: 0.15,
        flatShading: true,
      }),
    []
  );
  const crystalGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);

  // kubbe geometrisi: gürültüyle pürüzlendirilmiş mağara duvarı
  const domeGeo = useMemo(() => {
    const geo = new THREE.IcosahedronGeometry(MINE.caveRadius, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = hash3(v.x * 0.13, v.y * 0.13, v.z * 0.13);
      const n2 = hash3(v.x * 0.4 + 7, v.y * 0.4 + 7, v.z * 0.4 + 7);
      v.multiplyScalar(1 + (n - 0.5) * 0.14 + (n2 - 0.5) * 0.05);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  // sarkıtlar: tek InstancedMesh (1 draw call)
  useLayoutEffect(() => {
    const m = stalRef.current;
    if (!m) return;
    const dummy = new THREE.Object3D();
    stals.forEach((s, i) => {
      dummy.position.set(s.x, MINE.caveFloor + s.h / 2, s.z);
      dummy.rotation.set(0.06, s.rotY, 0.05);
      dummy.scale.set(s.r, s.h, s.r);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [stals]);

  // maden modeli: ada (yüzey, aynı görünüm) + mağara dekoru
  useEffect(() => {
    let alive = true;
    loadGltfCached(MODEL_URLS.mine)
      .then((g) => {
        if (!alive) return;
        boostMaterials(g.scene, 0.85);
        const box = new THREE.Box3().setFromObject(g.scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const s = 7 / Math.max(size.y, 0.001);

        // yüzeydeki maden adası — aynı yerde, aynı görünümde
        const ig = new THREE.Group();
        const inner = g.scene.clone(true);
        inner.scale.setScalar(s);
        inner.position.set(-center.x * s, -box.min.y * s, -center.z * s);
        ig.add(inner);
        setIsland(ig);

        // mağara içindeki terk edilmiş maden dekoru
        const dg = new THREE.Group();
        const inner2 = g.scene.clone(true);
        inner2.scale.setScalar(s * 0.72);
        inner2.position.set(
          -center.x * s * 0.72,
          -box.min.y * s * 0.72,
          -center.z * s * 0.72
        );
        dg.add(inner2);
        setDecor(dg);
      })
      .catch((e) => console.error("maden modeli", e));

    // giriş portalı (mana_fantasy_teamed_portal.glb)
    loadGltfCached(MODEL_URLS.portal)
      .then((g) => {
        if (!alive) return;
        boostMaterials(g.scene, 1.0);
        const box = new THREE.Box3().setFromObject(g.scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const s = 6.4 / Math.max(size.y, 0.001);
        const pg = new THREE.Group();
        const inner = g.scene.clone(true);
        inner.scale.setScalar(s);
        inner.position.set(-center.x * s, -box.min.y * s, -center.z * s);
        pg.add(inner);
        setPortalObj(pg);
      })
      .catch((e) => console.error("portal modeli", e));

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((state, dtraw) => {
    const dt = Math.min(dtraw, 0.05);
    const t = state.clock.elapsedTime;
    const st = useUI.getState();

    /* --- geçiş tetikleyicileri --- */
    const dEnter = Math.hypot(
      playerState.px - MINE.portal.x,
      playerState.pz - MINE.portal.z
    );
    if (!st.mineInside && dEnter < MINE.enterR && playerState.feetY < 4) {
      enterMine();
    }
    if (st.mineInside) {
      const dExit = Math.hypot(
        playerState.px - MINE.exit.x,
        playerState.pz - MINE.exit.z
      );
      if (dExit < 2.8 && playerState.feetY < MINE.caveFloor + 4) {
        exitMine();
      }
    }

    /* --- canlı efektler --- */
    if (portalLight.current)
      portalLight.current.intensity = 30 + Math.sin(t * 2.4) * 9;
    if (exitRing.current) {
      const m = exitRing.current.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 1.4 + Math.sin(t * 3.2) * 0.7;
    }
    if (exitGlow.current) {
      exitGlow.current.rotation.z += dt * 0.8;
      (exitGlow.current.material as THREE.MeshBasicMaterial).opacity =
        0.35 + Math.sin(t * 2.6) * 0.15;
    }
  });

  return (
    <group>
      {/* ==================== YÜZEY ==================== */}

      {/* maden adası — magical_abandoned_mine.glb, aynı yerde/aynı görünüm */}
      <group position={[MINE.x, 0, MINE.z]} rotation-y={MINE.rotY}>
        {island && <primitive object={island} />}
        <mesh position={[0, 0.06, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[2.6, 3.3, 44]} />
          <meshStandardMaterial
            color="#8a5cff"
            emissive="#8a5cff"
            emissiveIntensity={1.7}
            transparent
            opacity={0.8}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* GİRİŞ PORTALI — mana_fantasy_teamed_portal.glb */}
      <group position={[MINE.portal.x, 0, MINE.portal.z]} rotation-y={MINE.portal.rotY}>
        {portalObj && <primitive object={portalObj} />}
        <mesh position={[0, 0.06, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[2.6, 3.3, 44]} />
          <meshStandardMaterial
            color="#8a5cff"
            emissive="#8a5cff"
            emissiveIntensity={1.7}
            transparent
            opacity={0.8}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.05, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[3.8, 4.05, 44]} />
          <meshStandardMaterial
            color="#35f2ff"
            emissive="#35f2ff"
            emissiveIntensity={1.1}
            transparent
            opacity={0.5}
            side={THREE.DoubleSide}
          />
        </mesh>
        <pointLight
          ref={portalLight}
          position={[0, 2.8, 0]}
          color="#9a6bff"
          intensity={30}
          distance={22}
          decay={2}
        />
      </group>
      {/* tabela döndürülmeden her zaman okunur */}
      <primitive
        object={enterLabel}
        position={[MINE.portal.x, 7.8, MINE.portal.z]}
      />
      <Sparkles
        count={36}
        scale={[7, 6, 7]}
        position={[MINE.portal.x, 3.5, MINE.portal.z]}
        size={3.2}
        speed={0.3}
        color="#b98cff"
        opacity={0.6}
      />

      {/* ==================== YER ALTI MAĞARA ====================
          NOT: grup her zaman görünür — sahnedeki ışık sayısı sabit kalır,
          madene girerken shader yeniden derlemesi olmaz (kasma/çökme yok).
          Zeminin altında kaldığı için yüzeyden görünmez. */}
      <group>
        {/* kubbe */}
        <mesh
          geometry={domeGeo}
          position={[MINE.x, MINE.caveFloor + 8, MINE.z]}
        >
          <meshStandardMaterial
            color="#0c0a16"
            emissive="#1c1038"
            emissiveIntensity={0.5}
            roughness={0.95}
            metalness={0.08}
            flatShading
            side={THREE.BackSide}
          />
        </mesh>

        {/* zemin */}
        <mesh
          position={[MINE.x, MINE.caveFloor, MINE.z]}
          rotation-x={-Math.PI / 2}
        >
          <circleGeometry args={[MINE.caveRadius + 1, 40]} />
          <meshStandardMaterial
            color="#0b0a13"
            roughness={0.92}
            metalness={0.12}
          />
        </mesh>
        {/* iniş noktası parıltısı */}
        <mesh
          position={[MINE.x, MINE.caveFloor + 0.03, MINE.z]}
          rotation-x={-Math.PI / 2}
        >
          <planeGeometry args={[16, 16]} />
          <meshBasicMaterial
            map={glowTex}
            transparent
            opacity={0.5}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh
          position={[MINE.x, MINE.caveFloor + 0.05, MINE.z]}
          rotation-x={-Math.PI / 2}
        >
          <ringGeometry args={[2.2, 2.7, 40]} />
          <meshStandardMaterial
            color="#31f0ff"
            emissive="#31f0ff"
            emissiveIntensity={1.5}
            transparent
            opacity={0.7}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* genel mağara aydınlatması */}
        <pointLight
          position={[MINE.x, MINE.caveFloor + 6, MINE.z]}
          color="#6a5cff"
          intensity={44}
          distance={52}
          decay={1.8}
        />

        {/* kristal damarları (paylaşılan malzeme + geometri) */}
        {crystals.map((c, i) => (
          <mesh
            key={`c${i}`}
            geometry={crystalGeo}
            material={crystalMats[c.c]}
            position={[c.x, MINE.caveFloor + c.r * 0.9, c.z]}
            rotation={[c.tilt, c.rotY, c.tilt * 0.6]}
            scale={[c.r, c.r * 1.9, c.r]}
          />
        ))}

        {/* NPC'lerin çalıştığı maden damarları */}
        {MINE.workSpots.map((s, i) => (
          <group key={`w${i}`} position={[s.x, MINE.caveFloor, s.z]}>
            <mesh
              geometry={crystalGeo}
              material={crystalMats[i % 2]}
              position={[0, 1.15, 0]}
              scale={[1.1, 2.2, 1.1]}
            />
            <mesh position={[0, 0.04, 0]} rotation-x={-Math.PI / 2} material={ringMats[i % 2]}>
              <ringGeometry args={[1.3, 1.65, 28]} />
            </mesh>
          </group>
        ))}

        {/* sarkıt ve dikitler — tek instanced mesh */}
        <instancedMesh
          ref={stalRef}
          args={[stalGeo, stalMat, stals.length]}
          frustumCulled={false}
        />

        {/* terk edilmiş maden dekoru */}
        {decor && (
          <primitive
            object={decor}
            position={[MINE.x - 9, MINE.caveFloor, MINE.z + 7]}
            rotation-y={2.2}
          />
        )}

        {/* ÇIKIŞ portalı */}
        <group position={[MINE.exit.x, MINE.caveFloor, MINE.exit.z]}>
          <mesh ref={exitRing} position={[0, 0.07, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[2.1, 2.75, 44]} />
            <meshStandardMaterial
              color="#ff2fd6"
              emissive="#ff2fd6"
              emissiveIntensity={1.6}
              transparent
              opacity={0.85}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh ref={exitGlow} position={[0, 0.05, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[2.0, 36]} />
            <meshBasicMaterial
              map={glowTex}
              transparent
              opacity={0.4}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <pointLight
            position={[0, 2.2, 0]}
            color="#ff5fe0"
            intensity={20}
            distance={18}
            decay={2}
          />
          <primitive object={exitLabel} position={[0, 4.6, 0]} />
        </group>

        {/* mağara tozu */}
        <Sparkles
          count={130}
          scale={[38, 16, 38]}
          position={[MINE.x, MINE.caveFloor + 8, MINE.z]}
          size={2.6}
          speed={0.18}
          color="#7fd4ff"
          opacity={0.5}
        />
      </group>
    </group>
  );
}
