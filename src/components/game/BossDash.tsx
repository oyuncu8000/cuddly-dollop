"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import { MODEL_URLS, boundsFor } from "@/lib/arena";
import { useUI } from "@/lib/uiStore";
import { teleportRequest } from "@/lib/gameState";
import { sfxBoom, sfxWhoosh } from "@/lib/sfx";

/* Boss uçuş sabitleri */
const BOSS_SCALE_H = 3.4; // dünya yüksekliği
const DASH_DIST = 58; // uçuş mesafesi
const SPEED_MAX = 52;
const SPEED_RAMP = 0.28; // hızlanma süresi
const EXPLODE_T = 0.55; // patlama görsel süresi
const BOSS_YAW = Math.PI; // modelin ileri yönü (görsel testle ayarlanır)
const BOSS_PITCH = 0.25;

const TRAIL_N = 360;
const BURST_N = 240;

type Phase = "fly" | "boom";

/* yuvarlak yumuşak parçacık sprite'ı (kare nokta yerine) */
function makeDotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.6)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function BossDash() {
  const dash = useUI((s) => s.dash);
  const [gltf, setGltf] = React.useState<GLTFResultLike | null>(null);

  useEffect(() => {
    let alive = true;
    loadGltfCached(MODEL_URLS.boss)
      .then((g) => {
        if (!alive) return;
        setGltf(g);
        (window as unknown as { __bossReady?: boolean }).__bossReady = true;
      })
      .catch((e) => console.error("boss modeli", e));
    return () => {
      alive = false;
    };
  }, []);

  const dotTex = useMemo(() => makeDotTexture(), []);

  // iz parçacıkları (havuz)
  const trail = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(TRAIL_N * 3);
    const col = new Float32Array(TRAIL_N * 3);
    const life = new Float32Array(TRAIL_N);
    const vel = new Float32Array(TRAIL_N * 3);
    for (let i = 0; i < TRAIL_N; i++) pos[i * 3 + 1] = -999;
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return {
      geo,
      pos,
      col,
      life,
      vel,
      head: 0,
      mat: new THREE.PointsMaterial({
        size: 0.5,
        map: dotTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    };
  }, []);

  // patlama parçacıkları (havuz)
  const burst = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(BURST_N * 3);
    const col = new Float32Array(BURST_N * 3);
    const vel = new Float32Array(BURST_N * 3);
    const life = new Float32Array(BURST_N);
    for (let i = 0; i < BURST_N; i++) pos[i * 3 + 1] = -999;
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return {
      geo,
      pos,
      col,
      vel,
      life,
      mat: new THREE.PointsMaterial({
        size: 0.62,
        map: dotTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    };
  }, []);

  const bossRef = useRef<THREE.Group>(null!);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const lightRef = useRef<THREE.PointLight>(null!);
  const bossLight = useRef<THREE.PointLight>(null!);
  const shellRef = useRef<THREE.Mesh>(null!);
  const ringRef = useRef<THREE.Mesh>(null!);
  const phase = useRef<Phase>("fly");
  const t = useRef(0);
  const traveled = useRef(0);
  const origin = useRef({ x: 0, y: 0, z: 0, hx: 0, hz: 0 });
  const endPos = useRef({ x: 0, y: 0, z: 0 });
  const norm = useRef({ s: 1, cx: 0, cy: 0, cz: 0 });

  // model yüklendiğinde normalize et + animasyonu başlat
  useEffect(() => {
    if (!gltf) return;
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);
    const s = BOSS_SCALE_H / Math.max(size.y, 0.001);
    norm.current = { s, cx: center.x, cy: center.y, cz: center.z };
    const mixer = gltf.animations.length
      ? new THREE.AnimationMixer(gltf.scene)
      : null;
    if (mixer) mixer.clipAction(gltf.animations[0]).play();
    mixerRef.current = mixer;
    return () => {
      mixer?.stopAllAction();
    };
  }, [gltf]);

  // yeni dash başlangıcı
  useEffect(() => {
    if (!dash.active) return;
    const dx = Math.sin(dash.heading);
    const dz = Math.cos(dash.heading);
    origin.current = {
      x: dash.ox + dx * 3.6,
      y: dash.oy + 0.4,
      z: dash.oz + dz * 3.6,
      hx: dx,
      hz: dz,
    };
    phase.current = "fly";
    t.current = 0;
    traveled.current = 0;
    sfxWhoosh();
    // havuzları sıfırla
    trail.life.fill(0);
    burst.life.fill(0);
    for (let i = 0; i < TRAIL_N; i++) trail.pos[i * 3 + 1] = -999;
    for (let i = 0; i < BURST_N; i++) burst.pos[i * 3 + 1] = -999;
    if (bossRef.current) {
      bossRef.current.visible = true;
      bossRef.current.position.set(
        origin.current.x,
        origin.current.y,
        origin.current.z
      );
    }
    if (shellRef.current) shellRef.current.visible = false;
    if (ringRef.current) ringRef.current.visible = false;
    if (lightRef.current) lightRef.current.visible = false;
  }, [dash.active, dash.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const spawnTrail = (x: number, y: number, z: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const idx = trail.head;
      trail.head = (trail.head + 1) % TRAIL_N;
      const j = idx * 3;
      trail.pos[j] = x + (Math.random() - 0.5) * 1.4;
      trail.pos[j + 1] = y + (Math.random() - 0.5) * 1.4;
      trail.pos[j + 2] = z + (Math.random() - 0.5) * 1.4;
      trail.vel[j] = (Math.random() - 0.5) * 3 - origin.current.hx * 3;
      trail.vel[j + 1] = (Math.random() - 0.5) * 3;
      trail.vel[j + 2] = (Math.random() - 0.5) * 3 - origin.current.hz * 3;
      trail.life[idx] = 0.75;
      const mix = Math.random();
      trail.col[j] = 0.25 + mix * 0.55; // mavi -> mor
      trail.col[j + 1] = 0.9 - mix * 0.75;
      trail.col[j + 2] = 1.0;
    }
  };

  const spawnBurst = (x: number, y: number, z: number) => {
    for (let i = 0; i < BURST_N; i++) {
      const j = i * 3;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const sp = 6 + Math.random() * 14;
      burst.pos[j] = x;
      burst.pos[j + 1] = y;
      burst.pos[j + 2] = z;
      burst.vel[j] = Math.sin(ph) * Math.cos(th) * sp;
      burst.vel[j + 1] = Math.cos(ph) * sp * 0.8;
      burst.vel[j + 2] = Math.sin(ph) * Math.sin(th) * sp;
      burst.life[i] = 0.85 + Math.random() * 0.35;
      const mix = Math.random();
      burst.col[j] = 1.0;
      burst.col[j + 1] = 0.35 + mix * 0.5;
      burst.col[j + 2] = 0.25 + mix * 0.55;
    }
  };

  useFrame((_, dtraw) => {
    if (!dash.active || !gltf) return;
    const dt = Math.min(dtraw, 0.05);
    const o = origin.current;
    const boss = bossRef.current;
    const mixer = mixerRef.current;
    if (mixer) mixer.update(dt);

    if (phase.current === "fly") {
      // hızlanarak ileri
      t.current += dt;
      const speed =
        SPEED_MAX * Math.min(1, t.current / SPEED_RAMP) * (0.4 + 0.6 * Math.min(1, t.current / SPEED_RAMP));
      traveled.current += speed * dt;
      const x = o.x + o.hx * traveled.current;
      const y = o.y + Math.sin(t.current * 3) * 0.3;
      const z = o.z + o.hz * traveled.current;
      boss.position.set(x, y, z);
      boss.rotation.y = dash.heading + BOSS_YAW;
      boss.rotation.x = BOSS_PITCH;
      if (bossLight.current) bossLight.current.position.set(x, y + 1.2, z);
      spawnTrail(x, y, z, 7);
      if (traveled.current >= DASH_DIST) {
        // patlama!
        phase.current = "boom";
        t.current = 0;
        endPos.current = { x, y, z };
        sfxBoom();
        spawnBurst(x, y, z);
        boss.visible = false;
        if (shellRef.current) {
          shellRef.current.position.set(x, y, z);
          shellRef.current.visible = true;
        }
        if (ringRef.current) {
          ringRef.current.position.set(x, 0.12, z);
          ringRef.current.visible = true;
        }
        if (lightRef.current) {
          lightRef.current.position.set(x, y + 1.2, z);
          lightRef.current.visible = true;
        }
      }
    } else {
      // patlama genişlemesi
      t.current += dt;
      const k = Math.min(t.current / EXPLODE_T, 1);
      if (shellRef.current) {
        shellRef.current.scale.setScalar(0.5 + k * 11);
        (shellRef.current.material as THREE.MeshBasicMaterial).opacity =
          0.8 * (1 - k);
      }
      if (ringRef.current) {
        ringRef.current.scale.setScalar(1 + k * 16);
        (ringRef.current.material as THREE.MeshBasicMaterial).opacity =
          0.7 * (1 - k);
      }
      if (lightRef.current)
        lightRef.current.intensity = 420 * (1 - k) * (1 - k);
      if (k >= 1) {
        // bina olmadan bitir: karakteri patlama noktasına ışınla
        const st = useUI.getState();
        const { bx, bz } = boundsFor(st.arenaW, st.arenaD);
        teleportRequest.pending = true;
        teleportRequest.x = THREE.MathUtils.clamp(
          endPos.current.x,
          -bx,
          bx
        );
        teleportRequest.z = THREE.MathUtils.clamp(
          endPos.current.z,
          -bz,
          bz
        );
        teleportRequest.y = Math.max(0, endPos.current.y);
        useUI.setState({
          dash: { ...st.dash, active: false },
        });
        shellRef.current.visible = false;
        ringRef.current.visible = false;
        if (lightRef.current) lightRef.current.visible = false;
      }
    }

    /* --- iz parçacıklarını güncelle --- */
    for (let i = 0; i < TRAIL_N; i++) {
      if (trail.life[i] <= 0) continue;
      const j = i * 3;
      trail.life[i] -= dt;
      trail.pos[j] += trail.vel[j] * dt;
      trail.pos[j + 1] += trail.vel[j + 1] * dt;
      trail.pos[j + 2] += trail.vel[j + 2] * dt;
      trail.col[j] *= 1 - dt * 0.5;
      trail.col[j + 2] *= 1 - dt * 0.2;
      if (trail.life[i] <= 0) trail.pos[j + 1] = -999;
    }
    trail.geo.attributes.position.needsUpdate = true;
    trail.geo.attributes.color.needsUpdate = true;

    /* --- patlama parçacıklarını güncelle --- */
    let anyBurst = false;
    for (let i = 0; i < BURST_N; i++) {
      if (burst.life[i] <= 0) continue;
      anyBurst = true;
      const j = i * 3;
      burst.life[i] -= dt;
      burst.vel[j + 1] -= 9.5 * dt;
      burst.pos[j] += burst.vel[j] * dt;
      burst.pos[j + 1] += burst.vel[j + 1] * dt;
      burst.pos[j + 2] += burst.vel[j + 2] * dt;
      if (burst.life[i] <= 0) burst.pos[j + 1] = -999;
    }
    if (anyBurst) {
      burst.geo.attributes.position.needsUpdate = true;
    }
  });

  if (!dash.active || !gltf) {
    return (
      <>
        <points geometry={trail.geo} material={trail.mat} frustumCulled={false} />
        <points geometry={burst.geo} material={burst.mat} frustumCulled={false} />
        {/* patron ışığı hep mounted: dash başlarken shader yeniden derlemesi olmasın */}
        <pointLight
          ref={bossLight}
          color="#7a5cff"
          intensity={0}
          distance={20}
          decay={2}
        />
        <pointLight ref={lightRef} color="#ffa14d" intensity={0} distance={60} decay={2} />
      </>
    );
  }

  const { s, cx, cy, cz } = norm.current;

  return (
    <>
      <points geometry={trail.geo} material={trail.mat} frustumCulled={false} />
      <points geometry={burst.geo} material={burst.mat} frustumCulled={false} />

      <group ref={bossRef}>
        <group scale={s} position={[-cx * s, -cy * s, -cz * s]}>
          <primitive object={gltf.scene} />
        </group>
      </group>
      <pointLight
        ref={bossLight}
        color="#7a5cff"
        intensity={26}
        distance={20}
        decay={2}
      />

      {/* patlama kabuğu */}
      <mesh ref={shellRef} visible={false}>
        <sphereGeometry args={[1, 24, 18]} />
        <meshBasicMaterial
          color="#ffb36b"
          transparent
          opacity={0.8}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* yer şok dalgası */}
      <mesh ref={ringRef} visible={false} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.9, 1.15, 40]} />
        <meshBasicMaterial
          color="#ff7b3c"
          transparent
          opacity={0.7}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <pointLight ref={lightRef} color="#ffa14d" intensity={0} distance={60} decay={2} />
    </>
  );
}
