"use client";

import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import { useUI } from "@/lib/uiStore";

const nofx =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("nofx");

export default function Effects() {
  const quality = useUI((s) => s.quality);
  if (nofx || quality === "low") return null;
  return (
    // multisampling: 0 iken ince neon çizgiler-testere dişi (aliasing) yapar;
    // MSAA keskin ve stabil görüntü verir
    <EffectComposer multisampling={quality === "high" ? 4 : 2}>
      <Bloom
        mipmapBlur
        intensity={quality === "high" ? 0.85 : 0.6}
        luminanceThreshold={0.62}
        luminanceSmoothing={0.18}
      />
      <Vignette eskil={false} offset={0.26} darkness={0.62} />
    </EffectComposer>
  );
}
