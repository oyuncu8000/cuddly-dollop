"use client";

import { Stars, Sparkles } from "@react-three/drei";

export default function Atmosphere() {
  return (
    <>
      {/* loş mor ortam ışığı */}
      <ambientLight color="#3a2470" intensity={0.55} />
      {/* neon "ay" ışığı */}
      <directionalLight
        position={[24, 42, -18]}
        color="#8fd8ff"
        intensity={0.7}
      />
      <directionalLight
        position={[-30, 26, 22]}
        color="#ff5fd0"
        intensity={0.28}
      />

      {/* yıldızlar */}
      <Stars
        radius={150}
        depth={35}
        count={2000}
        factor={3.5}
        saturation={0.35}
        fade
        speed={0.6}
      />

      {/* süzülen neon parçacıklar */}
      <Sparkles
        count={170}
        scale={[104, 16, 56]}
        position={[0, 9, 0]}
        size={3}
        speed={0.32}
        color="#5df6ff"
        opacity={0.5}
      />
      <Sparkles
        count={130}
        scale={[104, 12, 56]}
        position={[0, 6.5, 0]}
        size={3.6}
        speed={0.26}
        color="#ff4fe0"
        opacity={0.45}
      />
    </>
  );
}
