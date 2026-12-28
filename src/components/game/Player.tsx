"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { input } from "@/lib/input";
import { useUI } from "@/lib/uiStore";
import { boundsFor, MINE } from "@/lib/arena";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import { MODEL_URLS } from "@/lib/arena";
import {
  playerState,
  teleportRequest,
  dashRequest,
} from "@/lib/gameState";
import { sfxWhoosh } from "@/lib/sfx";

/* ---------- sabitler ---------- */
const HOVER = 2.7; // süzülme irtifası (ayak yüksekliği)
const CRUISE_SPEED = 14;
const TAKEOFF_T = 0.55;
const LAND_T = 0.35;
const SCALE = 1.05;
const PITCH_CRUISE = 0.85; // ~49° hafif yatay uçuş pozu (model yüzü +Z)
const PITCH_GLIDE = 0.42; // ~24° süzülme pozu
const PITCH_TAKEOFF = -0.32; // havalanırken hafif geriye yaslanma
const MODEL_YAW_OFFSET = 0;

const ROLL_T = 0.55; // takla süresi
const DASH_WAIT = 2.6; // patronun uçuşu + patlama için bekleme

const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;
const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k: number) =>
  k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

function dampAngle(cur: number, target: number, lambda: number, dt: number) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-lambda * dt));
}

/* ---------- yumuşak iletişim gölgesi ---------- */
function useShadowTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, "rgba(0,0,0,0.85)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.4)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

type Phase = "idle" | "takeoff" | "cruise" | "glide" | "land" | "dash";

export default function Player() {
  const [gltf, setGltf] = useState<GLTFResultLike | null>(null);

  // Neon Byte Bunny — uzak URL'den (bir kez indirilir, IndexedDB'de saklanır)
  useEffect(() => {
    let alive = true;
    loadGltfCached(MODEL_URLS.bunny)
      .then((g) => alive && setGltf(g))
      .catch((e) => console.error("bunny modeli", e));
    return () => {
      alive = false;
    };
  }, []);

  // modelin gerçek sınırlarını ölç: GLB'nin orijini merkezdedir
  const rig = useMemo(() => {
    if (!gltf) return null;
    const m = gltf.scene;
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    return { model: m, modelMinY: box.min.y };
  }, [gltf]);

  const PIVOT_Y = rig ? -rig.modelMinY * SCALE : 1.0;

  const root = useRef<THREE.Group>(null!);
  const pivot = useRef<THREE.Group>(null!);
  const modelRef = useRef<THREE.Group>(null!);
  const shadow = useRef<THREE.Mesh>(null!);
  const lights = useRef<THREE.Group>(null!);

  const shadowTex = useShadowTexture();
  const camera = useThree((s) => s.camera);

  const s = useRef({
    phase: "idle" as Phase,
    t: 0,
    feetY: 0,
    speed: 0,
    pitch: 0,
    heading: Math.PI,
    vy: 0,
    bank: 0,
    bobT: 0,
    px: 0,
    pz: 0,
    camYaw: 0,
    camPitch: 0.4,
    camDist: 7.6,
    fov: 62,
    snapCam: false,
    dashBasePitch: 0,
    dashFeetY: 0,
    bossSpawned: false,
  });

  // ?wide=1 → dev hata ayıklama kamerası (üstten geniş bakış)
  const wide = useMemo(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).has("wide");
  }, []);
  useEffect(() => {
    if (wide) {
      s.current.camDist = 62;
      s.current.camPitch = 1.22;
    }
  }, [wide]);

  const tmp = useMemo(
    () => ({
      dir: new THREE.Vector3(),
      fw: new THREE.Vector3(),
      rt: new THREE.Vector3(),
      camTarget: new THREE.Vector3(),
      lookAt: new THREE.Vector3(0, 1.3, 0),
    }),
    []
  );

  // başlangıçta kamerayı ayarla
  useEffect(() => {
    camera.position.set(0, 5.2, 12);
    camera.lookAt(0, 1.3, 0);
  }, [camera]);

  useFrame((state, dtraw) => {
    // model henüz yüklenmediyse (rig null) JSX grupları yok — bekle
    if (!rig || !root.current || !pivot.current || !shadow.current || !lights.current)
      return;
    const dtCap =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("fast")
        ? 0.3
        : 0.05;
    const dt = Math.min(dtraw, dtCap);
    const v = s.current;
    const t = state.clock.elapsedTime;
    const st = useUI.getState();
    const { bx: BOUND_X, bz: BOUND_Z } = boundsFor(st.arenaW, st.arenaD);

    /* --- katman tabanı ve süzülme yüksekliği --- */
    // Yükseklikler HER ZAMAN tabana göre hesaplanır: yüzeyde taban 0,
    // mağarada kubbe tabanı. Aksi halde mağarada kalkış karakteri
    // y≈0'a (zemin düzleminin içine) fırlatırdı.
    const floorY = st.mineInside ? MINE.caveFloor : 0;
    const hoverH = st.mineInside ? MINE.hover : HOVER;

    /* --- güvenlik ağı: geçersiz durumda doğuş padına toparla --- */
    if (
      !Number.isFinite(v.px) ||
      !Number.isFinite(v.pz) ||
      !Number.isFinite(v.feetY)
    ) {
      v.px = 0;
      v.pz = 0;
      v.feetY = st.mineInside ? MINE.caveFloor : 0;
      v.speed = 0;
      v.vy = 0;
      v.phase = "idle";
      v.snapCam = true;
    }

    /* --- ışınlama talebi (patlama noktasına) --- */
    if (teleportRequest.pending) {
      teleportRequest.pending = false;
      v.px = teleportRequest.x;
      v.pz = teleportRequest.z;
      v.feetY = teleportRequest.y;
      v.speed = 0;
      v.phase = "glide";
      v.vy = 0;
      v.bossSpawned = false;
      v.snapCam = true;
    }

    /* --- dash talebi (X tuşu / çift dokunuş) — madende kapalı --- */
    if (dashRequest.queued) {
      dashRequest.queued = false;
      if (v.phase !== "dash" && rig && !st.mineInside) {
        v.phase = "dash";
        v.t = 0;
        v.speed = 0;
        v.bossSpawned = false;
        v.dashBasePitch = v.pitch;
        v.dashFeetY = Math.max(v.feetY, floorY + hoverH * 0.6);
      }
    }

    /* --- kamera girdilerini tüket --- */
    v.camYaw -= input.camDx * 0.0045;
    input.camDx = 0;
    v.camPitch = clamp(v.camPitch + input.camDy * 0.0035, 0.05, 1.25);
    input.camDy = 0;
    v.camDist = clamp(v.camDist + input.zoom, 4.5, wide ? 120 : 15);
    input.zoom = 0;

    /* --- hareket yönü (kameraya göre) --- */
    const active = input.mag > 0.25 && v.phase !== "dash";
    const magF = clamp(input.mag, 0.35, 1);
    tmp.fw.set(-Math.sin(v.camYaw), 0, -Math.cos(v.camYaw));
    tmp.rt.set(Math.cos(v.camYaw), 0, -Math.sin(v.camYaw));
    tmp.dir
      .set(
        tmp.fw.x * input.my + tmp.rt.x * input.mx,
        0,
        tmp.fw.z * input.my + tmp.rt.z * input.mx
      )
      .normalize();
    const moveHeading = Math.atan2(tmp.dir.x, tmp.dir.z);

    /* --- durum makinesi --- */
    switch (v.phase) {
      case "idle": {
        v.feetY = damp(v.feetY, floorY, 10, dt);
        v.pitch = damp(v.pitch, 0, 8, dt);
        v.speed = damp(v.speed, 0, 8, dt);
        v.bank = damp(v.bank, 0, 6, dt);
        if (active) {
          v.phase = "takeoff";
          v.t = 0;
          v.heading = dampAngle(v.heading, moveHeading, 20, dt);
        }
        break;
      }

      case "takeoff": {
        v.t += dt;
        const k = Math.min(v.t / TAKEOFF_T, 1);
        v.feetY = floorY + hoverH * easeOutCubic(k);
        v.pitch = damp(v.pitch, PITCH_TAKEOFF, 9, dt);
        v.speed = damp(v.speed, 0, 6, dt);
        v.heading = dampAngle(v.heading, moveHeading, 7, dt);
        if (k >= 1) {
          v.phase = active ? "cruise" : "glide";
          v.vy = 0;
          v.bobT = 0;
        }
        break;
      }

      case "cruise": {
        v.bobT += dt * 4.2;
        const bob = Math.sin(v.bobT) * 0.16;
        v.feetY = damp(v.feetY, floorY + hoverH + bob, 3.2, dt);
        v.speed = damp(v.speed, CRUISE_SPEED * magF, 7, dt);
        v.pitch = damp(v.pitch, PITCH_CRUISE, 5, dt);
        const prevHeading = v.heading;
        v.heading = dampAngle(v.heading, moveHeading, 6.5, dt);
        const turn = Math.abs(v.heading - prevHeading) / Math.max(dt, 1e-4);
        v.bank = damp(v.bank, clamp(turn * 0.55, -0.55, 0.55), 4, dt);
        v.px += Math.sin(v.heading) * v.speed * dt;
        v.pz += Math.cos(v.heading) * v.speed * dt;
        if (!active) {
          v.phase = "glide";
          v.vy = 0;
        }
        break;
      }

      case "glide": {
        v.pitch = damp(v.pitch, PITCH_GLIDE, 3.5, dt);
        v.speed = damp(v.speed, 4.2, 1.4, dt);
        v.vy = damp(v.vy, -2.1, 1.5, dt);
        v.feetY += v.vy * dt;
        v.bank = damp(v.bank, Math.sin(t * 2.6) * 0.1, 3, dt);
        v.px += Math.sin(v.heading) * v.speed * dt;
        v.pz += Math.cos(v.heading) * v.speed * dt;
        if (v.feetY <= floorY) {
          v.feetY = floorY;
          v.phase = "land";
          v.t = 0;
        } else if (active) {
          v.phase = "cruise";
          v.vy = 0;
        }
        break;
      }

      case "land": {
        v.t += dt;
        v.pitch = damp(v.pitch, 0, 10, dt);
        v.speed = damp(v.speed, 0, 8, dt);
        v.bank = damp(v.bank, 0, 8, dt);
        const k = Math.min(v.t / LAND_T, 1);
        if (modelRef.current) {
          modelRef.current.scale.y = 1 - 0.13 * Math.sin(k * Math.PI);
        }
        if (k >= 1) {
          v.phase = "idle";
          if (modelRef.current) modelRef.current.scale.y = 1;
        }
        if (active && k > 0.55) {
          v.phase = "takeoff";
          v.t = 0;
        }
        break;
      }

      case "dash": {
        // X: takla at → patron ortaya çıkar ve ileri fırlar → patlama → ışınlanma
        v.t += dt;
        v.speed = damp(v.speed, 0, 6, dt);
        v.bank = damp(v.bank, 0, 6, dt);
        if (v.t < ROLL_T) {
          // tam 360° öne takla
          const k = easeInOut(v.t / ROLL_T);
          v.pitch = v.dashBasePitch + Math.PI * 2 * k;
          // takla sırasında hafif yükselme yayı
          v.feetY = v.dashFeetY + Math.sin(k * Math.PI) * 1.2;
          if (active) v.heading = dampAngle(v.heading, moveHeading, 6, dt);
        } else {
          if (!v.bossSpawned) {
            v.bossSpawned = true;
            v.pitch = PITCH_CRUISE;
            st.startDash(v.px, v.feetY, v.pz, v.heading);
          }
          // Güvenlik ağı: patron yüklenemediyse/çıkmazsa dash kendini bitirsin
          if (v.t > ROLL_T + 6) {
            const dxx = Math.sin(v.heading);
            const dzz = Math.cos(v.heading);
            v.px = clamp(v.px + dxx * 40, -BOUND_X, BOUND_X);
            v.pz = clamp(v.pz + dzz * 40, -BOUND_Z, BOUND_Z);
            v.feetY = Math.max(v.feetY, floorY + hoverH);
            v.phase = "glide";
            v.vy = 0;
            v.bossSpawned = false;
            v.snapCam = true;
            useUI.setState({ dash: { ...st.dash, active: false } });
          }
          // patron uçarken yerinde süzül
          v.feetY = damp(v.feetY, HOVER, 2.5, dt);
          v.pitch = damp(v.pitch, 0.15, 3, dt);
        }
        break;
      }
    }

    /* --- arena sınırı / maden kubbesi sınırı --- */
    if (st.mineInside) {
      // yer altı: mağara duvarları yuvarlak sınır
      const cdx = v.px - MINE.x;
      const cdz = v.pz - MINE.z;
      const cd = Math.hypot(cdx, cdz);
      const maxR = MINE.playRadius;
      if (cd > maxR) {
        v.px = MINE.x + (cdx / cd) * maxR;
        v.pz = MINE.z + (cdz / cd) * maxR;
      }
    } else {
      v.px = clamp(v.px, -BOUND_X, BOUND_X);
      v.pz = clamp(v.pz, -BOUND_Z, BOUND_Z);
    }

    /* --- KATI ZEMİN: hiçbir faz/bug'da zemine girilemez --- */
    // yüzeyde zemin y=0, mağarada kubbe tabanı. Karakterin ayağı
    // her koşulda bu seviyenin üstünde kalır; aşağı sızarsa anında
    // zemine oturtulur ve iniş fazına alınır.
    if (v.feetY < floorY) {
      v.feetY = floorY;
      v.vy = 0;
      if (v.phase === "glide" || v.phase === "cruise") {
        v.phase = "land";
        v.t = 0;
      }
    }
    // mağarada yükselme kilidi: zıplama/yükselme yok, alçak süzülme
    if (st.mineInside && v.feetY > floorY + MINE.hoverMax) {
      v.feetY = floorY + MINE.hoverMax;
      v.vy = Math.min(v.vy, 0);
    }

    /* --- gövde yerleşimi --- */
    root.current.position.set(v.px, v.feetY, v.pz);
    root.current.rotation.y = v.heading + MODEL_YAW_OFFSET;
    pivot.current.rotation.x = v.pitch;
    pivot.current.rotation.z = -v.bank;

    /* --- iletişim gölgesi (yer altında gizli) --- */
    const sh = shadow.current;
    const shVisible = !st.mineInside && v.feetY > -1.5;
    sh.visible = shVisible;
    if (shVisible) {
      sh.position.set(v.px, 0.03, v.pz);
      const sc = clamp(1.7 - v.feetY * 0.12, 0.55, 1.7);
      sh.scale.setScalar(sc);
      (sh.material as THREE.MeshBasicMaterial).opacity = clamp(
        0.55 - v.feetY * 0.075,
        0.05,
        0.55
      );
    }

    /* --- karakter ışıkları --- */
    lights.current.position.set(v.px, v.feetY + 1.4, v.pz);

    /* --- 3. şahıs kamera (yer altında taban mağara zemini) --- */
    const camMinY = st.mineInside ? MINE.caveFloor + 0.7 : 0.7;
    if (v.snapCam) {
      v.snapCam = false;
      const dist = v.camDist + 1.7;
      const cp = Math.min(v.camPitch, 1.35);
      camera.position.set(
        v.px + Math.sin(v.camYaw) * Math.cos(cp) * dist,
        v.feetY + 1.1 + Math.sin(cp) * dist,
        v.pz + Math.cos(v.camYaw) * Math.cos(cp) * dist
      );
      if (camera.position.y < camMinY) camera.position.y = camMinY;
    } else {
      const air = v.phase === "cruise" || v.phase === "glide" ? 1.7 : 0;
      const dist = v.camDist + air + v.speed * 0.055;
      const cp = Math.min(v.camPitch, 1.35);
      tmp.camTarget.set(
        v.px + Math.sin(v.camYaw) * Math.cos(cp) * dist,
        v.feetY + 1.1 + Math.sin(cp) * dist,
        v.pz + Math.cos(v.camYaw) * Math.cos(cp) * dist
      );
      camera.position.x = damp(camera.position.x, tmp.camTarget.x, 5, dt);
      camera.position.y = damp(camera.position.y, tmp.camTarget.y, 4.5, dt);
      camera.position.z = damp(camera.position.z, tmp.camTarget.z, 5, dt);
      if (camera.position.y < camMinY) camera.position.y = camMinY;
    }

    tmp.lookAt.set(v.px, v.feetY + PIVOT_Y + 0.2, v.pz);
    camera.lookAt(tmp.lookAt);

    const fovTarget = 62 + (v.speed / CRUISE_SPEED) * 9;
    const cam = camera as THREE.PerspectiveCamera;
    v.fov = damp(v.fov, fovTarget, 3, dt);
    if (Math.abs(cam.fov - v.fov) > 0.01) {
      cam.fov = v.fov;
      cam.updateProjectionMatrix();
    }

    /* --- ilk uçuş işareti --- */
    if (v.phase !== "idle" && !st.hasFlown) {
      useUI.getState().patch({ hasFlown: true });
    }

    /* --- paylaşılan durum (kutu tıklama mesafesi vb.) --- */
    playerState.px = v.px;
    playerState.pz = v.pz;
    playerState.feetY = v.feetY;

    // dev kancası: istenen noktaya ışınlan (test)
    const w = window as unknown as {
      __tp?: (x: number, y: number, z: number) => void;
    };
    if (!w.__tp) {
      w.__tp = (x: number, y: number, z: number) => {
        teleportRequest.pending = true;
        teleportRequest.x = x;
        teleportRequest.y = y;
        teleportRequest.z = z;
      };
    }

    /* --- hata ayıklama kancası (dev) --- */
    (window as unknown as { __dbg: object }).__dbg = {
      phase: v.phase,
      px: Math.round(v.px * 10) / 10,
      pz: Math.round(v.pz * 10) / 10,
      feetY: Math.round(v.feetY * 10) / 10,
      speed: Math.round(v.speed * 10) / 10,
      heading: Math.round((v.heading * 180) / Math.PI),
      bounds: [Math.round(BOUND_X), Math.round(BOUND_Z)],
      dash: st.dash.active ? st.dash.id : 0,
    };
  });

  if (!rig) return null;

  return (
    <>
      {/* gövde: pozisyon + dönüş */}
      <group ref={root}>
        <group ref={pivot} position={[0, PIVOT_Y, 0]}>
          <group ref={modelRef} position={[0, -PIVOT_Y, 0]}>
            <group position-y={-rig.modelMinY * SCALE}>
              <primitive object={rig.model} scale={SCALE} />
            </group>
          </group>
        </group>
      </group>

      {/* yumuşak gölge */}
      <mesh ref={shadow} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[1.35, 28]} />
        <meshBasicMaterial
          map={shadowTex}
          transparent
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>

      {/* karakteri aydınlatan neon ışıklar */}
      <group ref={lights}>
        <pointLight
          position={[1.9, 0.6, 2.8]}
          color="#ff4fd8"
          intensity={32}
          distance={14}
          decay={2}
        />
        <pointLight
          position={[-1.3, 2.7, -2.6]}
          color="#35f2ff"
          intensity={36}
          distance={14}
          decay={2}
        />
        <pointLight
          position={[0, -0.6, 0]}
          color="#8a5cff"
          intensity={14}
          distance={7}
          decay={2}
        />
      </group>
    </>
  );
}
