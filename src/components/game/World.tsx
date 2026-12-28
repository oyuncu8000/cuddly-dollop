"use client";

import React, { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { loadGltfCached, type GLTFResultLike } from "@/lib/assetCache";
import { MODEL_URLS, WORLD_TERRAIN_SPAN } from "@/lib/arena";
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

export default function World() {
  const gltfRef = useRef<GLTFResultLike | null>(null);
  const [sceneObj, setSceneObj] = React.useState<THREE.Group | null>(null);

  const groundGroupRef = useRef<THREE.Group>(null!);
  const skyGroupRef = useRef<THREE.Group>(null!);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const cur = useRef({ w: useUI.getState().arenaW, d: useUI.getState().arenaD });
  const groundTop = useRef<number | null>(null);

  const pylonsRef = useRef<(THREE.Group | null)[]>([]);
  const frameNorth = useRef<THREE.Mesh>(null!);
  const frameSouth = useRef<THREE.Mesh>(null!);
  const frameWest = useRef<THREE.Mesh>(null!);
  const frameEast = useRef<THREE.Mesh>(null!);

  // starry_night.glb — zemin + gökyüzü (bir kez indirilir, sonra önbellek)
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

    // dünya malzemelerini kendi dokusuyla kendinden aydınlık yap (neon stil):
    // baseColor haritasını emissiveMap olarak da bağla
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

    // gök malzemeleri: fog kapalı + kendinden aydınlık (aşağıda toplanıyor)

    // arazi grubunu ayır: zemin büyüdükçe sadece bu ölçeklenir
    // (GLTFLoader isimlerdeki noktaları temizler: Plane.001_0 -> Plane001_0)
    // düğümler 3 katman derinde: scene > Sketchfab_model > root > GLTF_SceneRootNode > ...
    const findLoose = (prefix: string) => {
      const hits: THREE.Object3D[] = [];
      sceneObj.traverse((c) => {
        if (c !== sceneObj && c.name.replace(/\s/g, "").startsWith(prefix))
          hits.push(c);
      });
      return hits[0] || null;
    };
    const groundObj = findLoose("Plane_1");
    const baseObj = findLoose("Plane001");
    const skyObjs = (["Sphere_2", "Sphere001", "Cube_6", "Cube6"] as string[])
      .map((p) => findLoose(p))
      .filter(Boolean) as THREE.Object3D[];

    if (groundObj) {
      (groundObj.parent || sceneObj).remove(groundObj);
      groundGroupRef.current.add(groundObj);
      // arazi üst yüzey yüksekliğini bir kez ölç
      const box = new THREE.Box3().setFromObject(groundObj);
      groundTop.current = box.max.y;
      boost(groundObj);
    }
    if (baseObj) {
      (baseObj.parent || sceneObj).remove(baseObj);
      groundGroupRef.current.add(baseObj);
      boost(baseObj);
    }
    skyObjs.forEach((o) => {
      (o.parent || sceneObj).remove(o);
      skyGroupRef.current.add(o);
      boost(o);
    });
    // kalanlar (ölü silindirler vb.) gizli
    sceneObj.visible = false;

    // dev hata ayıklama kancası
    (window as unknown as { __world: object }).__world = {
      groundChildren: groundGroupRef.current.children.length,
      skyChildren: skyGroupRef.current.children.length,
      groundTop: groundTop.current,
      groundName: groundObj?.name,
      skyNames: skyObjs.map((o) => o.name),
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

    // zemin ölçeği: arena genişliği / arazi açıklığı
    const s = w / WORLD_TERRAIN_SPAN;
    if (groundGroupRef.current) {
      groundGroupRef.current.scale.setScalar(s);
      if (groundTop.current !== null)
        groundGroupRef.current.position.y = -groundTop.current * s + 0.22;
    }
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
      {/* starry night arazisi + gökyüzü */}
      <group ref={groundGroupRef} />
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
