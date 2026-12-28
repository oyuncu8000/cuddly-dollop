"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense, useRef, useState } from "react";
import Scene from "./Scene";
import InputLayer from "./InputLayer";
import Joystick from "./Joystick";
import Hud from "./Hud";
import Gate from "./Gate";

export default function Game() {
  const captureRef = useRef<HTMLDivElement | null>(null);
  const [entered, setEntered] = useState(false);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#02000a" }}>
      {entered && (
        <Canvas
          // tıklama/dokunma olayları capture katmanından beslenir:
          // kutulara tıklama kamera sürükleme katmanıyla uyumlu çalışır
          eventSource={captureRef as unknown as React.MutableRefObject<HTMLElement>}
          eventPrefix="client"
          dpr={[1, 1.75]}
          camera={{ fov: 62, near: 0.1, far: 500, position: [0, 5.5, 13] }}
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: "high-performance",
          }}
          onCreated={({ gl }) => {
            gl.toneMappingExposure = 1.08;
          }}
        >
          <Suspense fallback={null}>
            <Scene />
          </Suspense>
        </Canvas>
      )}

      {/* Kamera sürükleme / dokunma yakalama katmanı (canvas üstünde) */}
      <div
        ref={captureRef}
        className="capture"
        style={entered ? undefined : { display: "none" }}
      />

      {entered && (
        <>
          <InputLayer captureRef={captureRef} />
          {/* HUD */}
          <Hud />
          {/* Mobil joystick */}
          <Joystick />
        </>
      )}

      {/* İndirme + kullanıcı adı kapısı */}
      {!entered && <Gate onDone={() => setEntered(true)} />}
    </div>
  );
}
