"use client";

import World from "./World";
import Rocks from "./Rocks";
import Buildings from "./Buildings";
import NPCs from "./NPCs";
import Player from "./Player";
import BossDash from "./BossDash";
import Effects from "./Effects";
import { Sparkles } from "@react-three/drei";

// dev/test paramları:
//   ?min=1       → starry world modeli yok (hafif sahne)
//   ?worldonly=1 → sadece starry world (kaya/binasız)
//   ?lite=1      → NPC'ler yok
//   ?nofx=1      → bloom/postprocessing yok
const p =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search)
    : new URLSearchParams();
const MIN = p.has("min");
const WORLDONLY = p.has("worldonly");

export default function Scene() {
  return (
    <>
      {/* Sis + arka plan (starry night kubbesi fog'suz render edilir) */}
      <color attach="background" args={["#02000a"]} />
      <fogExp2 attach="fog" args={["#0a0524", 0.009]} />

      {/* süzülen neon parçacıklar */}
      <Sparkles
        count={150}
        scale={[110, 18, 62]}
        position={[0, 9, 0]}
        size={3}
        speed={0.32}
        color="#5df6ff"
        opacity={0.5}
      />
      <Sparkles
        count={110}
        scale={[110, 14, 62]}
        position={[0, 6.5, 0]}
        size={3.6}
        speed={0.26}
        color="#ff4fe0"
        opacity={0.45}
      />

      <World />
      {WORLDONLY ? null : (
        <>
          <Rocks />
          <Buildings />
          {!MIN && <NPCs />}
          <Player />
          <BossDash />
        </>
      )}
      <Effects />
    </>
  );
}
