"use client";

import React, { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import { MODEL_URLS } from "@/lib/arena";
import { useUI } from "@/lib/uiStore";

const SKY_SCALE = 2.6; // gökyüzü kubbesi sabit: r ≈ 90.65 * 2.6 ≈ 236
const damp = THREE.MathUtils.damp;

// ?min=1 → starry world modeli yüklenmez (hafif test sahnesi)
const MINWORLD =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("min");

/* ---------- neon direk ---------- */
function Pylon({ color, lightColor }: { color: string; lightColor: string }) {
  return (
    <group>
      <mesh position={[0, 2.1, 0]}>
        <cylinderGeometry args={[0.1, 0.16, 4.2, 10]} />
        <meshStandardMaterial color="#0a0a14" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh position={[0, 4.45, 0]}>
        <icosahedronGeometry args={[0.3, 1]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={3.2}
          roughness={0.3}
        />
      </mesh>
      <pointLight
        position={[0, 4.45, 0]}
        color={lightColor}
        intensity={38}
        distance={30}
        decay={2}
      />
      <mesh position={[0, 0.06, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.55, 0.8, 28]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.6}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

const frameMat = new THREE.MeshStandardMaterial({
  color: "#180018",
  emissive: new THREE.Color("#ff2fd6"),
  emissiveIntensity: 2.4,
  roughness: 0.4,
  metalness: 0.2,
});
const frameMat2 = new THREE.MeshStandardMaterial({
  color: "#001418",
  emissive: new THREE.Color("#31f0ff"),
  emissiveIntensity: 2.2,
  roughness: 0.4,
  metalness: 0.2,
});

/* Direk ankorajları: arena kenar çarpanları (±1 = köşe/kenar) */
const PYLON_ANCHORS: { fx: number; fz: number; c: string; l: string }[] = [
  { fx: -1, fz: -1, c: "#31f0ff", l: "#31f0ff" },
  { fx: 1, fz: -1, c: "#ff2fd6", l: "#ff5fe0" },
  { fx: -1, fz: 1, c: "#ff2fd6", l: "#ff5fe0" },
  { fx: 1, fz: 1, c: "#31f0ff", l: "#31f0ff" },
  { fx: 0, fz: -1, c: "#9a4dff", l: "#a86bff" },
  { fx: 0, fz: 1, c: "#9a4dff", l: "#a86bff" },
  { fx: -1, fz: 0, c: "#31f0ff", l: "#31f0ff" },
  { fx: 1, fz: 0, c: "#9a4dff", l: "#a86bff" },
];

/* ---------- prosedürel neon zemin dokusu ---------- */
// Kesintisiz ızgara: GLB arazi yamalarının yırtık/bozuk görünümü yerine
// dikişsiz, arenayla birlikte büyüyen tek bir zemin.
function makeGroundTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;

  // taban: koyu mor-lacivert degrade
  const base = g.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, "#0d0b1e");
  base.addColorStop(1, "#07060f");
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);

  // ince alt ızgara
  g.strokeStyle = "rgba(122, 82, 255, 0.10)";
  g.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    g.beginPath();
    g.moveTo(i + 0.5, 0);
    g.lineTo(i + 0.5, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i + 0.5);
    g.lineTo(512, i + 0.5);
    g.stroke();
  }

  // ana neon ızgara çizgileri
  g.strokeStyle = "rgba(64, 236, 255, 0.20)";
  g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    g.beginPath();
    g.moveTo(i + 1, 0);
    g.lineTo(i + 1, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i + 1);
    g.lineTo(512, i + 1);
    g.stroke();
  }

  // kesişimlerde parlayan noktalar
  for (let x = 0; x <= 512; x += 128) {
    for (let y = 0; y <= 512; y += 128) {
      const dot = g.createRadialGradient(x, y, 0, x, y, 7);
      dot.addColorStop(0, "rgba(255, 79, 224, 0.55)");
      dot.addColorStop(1, "rgba(255, 79, 224, 0)");
      g.fillStyle = dot;
      g.fillRect(x - 7, y - 7, 14, 14);
    }
  }

  // hafif gölgeli lekeler (düz ama boş durmayan bir doku hissi)
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 24 + Math.random() * 60;
    const spot = g.createRadialGradient(x, y, 0, x, y, r);
    spot.addColorStop(0, "rgba(20, 16, 48, 0.35)");
    spot.addColorStop(1, "rgba(20, 16, 48, 0)");
    g.fillStyle = spot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* ---------- merkez yumuşak parıltı dokusu ---------- */
function makeGlowTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 8, 128, 128, 126);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function World() {
  const gltfRef = useRef<GLTFResultLike | null>(null);
  const [sceneObj, setSceneObj] = React.useState<THREE.Group | null>(null);

  const groundRef = useRef<THREE.Mesh>(null!);
  const glowRef = useRef<THREE.Mesh>(null!);
  const skyGroupRef = useRef<THREE.Group>(null!);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const cur = useRef({ w: useUI.getState().arenaW, d: useUI.getState().arenaD });

  const pylonsRef = useRef<(THREE.Group | null)[]>([]);
  const frameNorth = useRef<THREE.Mesh>(null!);
  const frameSouth = useRef<THREE.Mesh>(null!);
  const frameWest = useRef<THREE.Mesh>(null!);
  const frameEast = useRef<THREE.Mesh>(null!);

  const groundTex = useRef<THREE.CanvasTexture | null>(null);
  const glowTex = useRef<THREE.CanvasTexture | null>(null);
  if (typeof window !== "undefined" && !groundTex.current) {
    groundTex.current = makeGroundTexture();
    glowTex.current = makeGlowTexture("rgba(70, 225, 255, 0.34)");
  }

  // starry_night.glb — sadece gökyüzü kubbesi (zemin artık prosedürel)
  useEffect(() => {
    if (MINWORLD) return;
    let alive = true;
    loadGltfCached(MODEL_URLS.world)
      .then((gltf) => {
        if (!alive) return;
        gltfRef.current = gltf;
        setSceneObj(gltf.scene);
      })
      .catch((e) => console.error("world yüklenemedi", e));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!sceneObj) return;
    const gltf = gltfRef.current!;

    const mixer = gltf.animations.length
      ? new THREE.AnimationMixer(sceneObj)
      : null;
    if (mixer) mixer.clipAction(gltf.animations[0]).play();
    mixerRef.current = mixer;

    const boost = (o: THREE.Object3D | null) => {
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
            std.emissiveIntensity = 0.85;
          }
          std.fog = false;
          std.needsUpdate = true;
        });
      });
    };

    // sadece gökyüzü katmanları alınır; arazi yamaları (Plane_1, Plane001)
    // ve ölü silindirler tamamen atılır — zemin artık prosedürel
    const findLoose = (prefix: string) => {
      const hits: THREE.Object3D[] = [];
      sceneObj.traverse((c) => {
        if (c !== sceneObj && c.name.replace(/\s/g, "").startsWith(prefix))
          hits.push(c);
      });
      return hits[0] || null;
    };
    const skyObjs = (["Sphere_2", "Sphere001", "Cube_6", "Cube6"] as string[])
      .map((p) => findLoose(p))
      .filter(Boolean) as THREE.Object3D[];

    skyObjs.forEach((o) => {
      (o.parent || sceneObj).remove(o);
      skyGroupRef.current.add(o);
      boost(o);
    });
    sceneObj.visible = false;

    // dev hata ayıklama kancası
    (window as unknown as { __world: object }).__world = {
      skyChildren: skyGroupRef.current.children.length,
      skyNames: skyObjs.map((o) => o.name),
      ground: "procedural",
    };

    return () => {
      mixer?.stopAllAction();
      mixerRef.current = null;
    };
  }, [sceneObj]);

  useFrame((_, dtraw) => {
    const dt = Math.min(dtraw, 0.05);
    const st = useUI.getState();
    cur.current.w = damp(cur.current.w, st.arenaW, 2.5, dt);
    cur.current.d = damp(cur.current.d, st.arenaD, 2.5, dt);
    const w = cur.current.w;
    const d = cur.current.d;

    // zemin: arenanın tamamını kaplayan tek parça (kenar payı ile)
    const gw = w + 14;
    const gd = d + 14;
    if (groundRef.current) {
      groundRef.current.scale.set(gw, gd, 1);
      const tex = groundTex.current;
      if (tex) {
        const rx = gw / 16;
        const rz = gd / 16;
        if (
          Math.abs(tex.repeat.x - rx) > 0.01 ||
          Math.abs(tex.repeat.y - rz) > 0.01
        ) {
          tex.repeat.set(rx, rz);
        }
      }
    }
    if (glowRef.current) glowRef.current.scale.setScalar(w * 0.16);
    if (skyGroupRef.current) skyGroupRef.current.scale.setScalar(SKY_SCALE);

    // direkler ve çerçeve arena sınırını takip etsin
    pylonsRef.current.forEach((g, i) => {
      const a = PYLON_ANCHORS[i];
      if (!g) return;
      g.position.set((a.fx * (w - 6)) / 2, 0, (a.fz * (d - 6)) / 2);
    });
    if (frameNorth.current) {
      frameNorth.current.position.z = -d / 2;
      frameNorth.current.scale.x = (w + 0.4) / 112;
    }
    if (frameSouth.current) {
      frameSouth.current.position.z = d / 2;
      frameSouth.current.scale.x = (w + 0.4) / 112;
    }
    if (frameWest.current) {
      frameWest.current.position.x = -w / 2;
      frameWest.current.scale.z = (d + 0.4) / 63;
    }
    if (frameEast.current) {
      frameEast.current.position.x = w / 2;
      frameEast.current.scale.z = (d + 0.4) / 63;
    }

    mixerRef.current?.update(dt);
  });

  return (
    <group>
      {/* prosedürel neon zemin — dikişsiz, arenayla büyür */}
      <mesh ref={groundRef} rotation-x={-Math.PI / 2} position-y={0}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial
          map={groundTex.current || undefined}
          emissiveMap={groundTex.current || undefined}
          emissive="#cfd8ff"
          emissiveIntensity={0.5}
          color="#8e90b8"
          roughness={0.92}
          metalness={0.18}
        />
      </mesh>

      {/* doğuş padının altındaki yumuşak parıltı */}
      <mesh ref={glowRef} rotation-x={-Math.PI / 2} position-y={0.015}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={glowTex.current || undefined}
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* starry night gökyüzü kubbesi */}
      <group ref={skyGroupRef} />

      {/* Arena çerçevesi (neon borular) — zeminle birlikte büyür */}
      <mesh ref={frameNorth} position={[0, 0.1, -31.5]} material={frameMat}>
        <boxGeometry args={[112, 0.14, 0.4]} />
      </mesh>
      <mesh ref={frameSouth} position={[0, 0.1, 31.5]} material={frameMat}>
        <boxGeometry args={[112, 0.14, 0.4]} />
      </mesh>
      <mesh ref={frameWest} position={[-56, 0.1, 0]} material={frameMat2}>
        <boxGeometry args={[0.4, 0.14, 63]} />
      </mesh>
      <mesh ref={frameEast} position={[56, 0.1, 0]} material={frameMat2}>
        <boxGeometry args={[0.4, 0.14, 63]} />
      </mesh>

      {/* Neon direkler */}
      {PYLON_ANCHORS.map((a, i) => (
        <group
          key={i}
          ref={(g) => {
            pylonsRef.current[i] = g;
          }}
        >
          <Pylon color={a.c} lightColor={a.l} />
        </group>
      ))}

      {/* Doğuş / iniş padı */}
      <mesh position={[0, 0.05, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.9, 2.25, 48]} />
        <meshStandardMaterial
          color="#31f0ff"
          emissive="#31f0ff"
          emissiveIntensity={1.6}
          transparent
          opacity={0.75}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.05, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[3.1, 3.3, 48]} />
        <meshStandardMaterial
          color="#ff2fd6"
          emissive="#ff2fd6"
          emissiveIntensity={1.1}
          transparent
          opacity={0.4}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}
