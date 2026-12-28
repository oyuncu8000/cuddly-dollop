// WebAudio ile sentezlenmiş sesler — ses dosyası yok, zip küçük kalır.

let ctx: AudioContext | null = null;

export function ensureAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
  }
  if (ctx.state === "suspended") void ctx.resume();
}

function now() {
  return ctx ? ctx.currentTime : 0;
}

function tone(
  freq: number,
  t0: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  slideTo?: number
) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(
  t0: number,
  dur: number,
  vol: number,
  filterType: BiquadFilterType,
  f0: number,
  f1?: number
) {
  if (!ctx) return;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const flt = ctx.createBiquadFilter();
  flt.type = filterType;
  flt.frequency.setValueAtTime(f0, t0);
  if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(flt).connect(g).connect(ctx.destination);
  src.start(t0);
}

/** Şans kutusu açılışı: parlak arpej + ışıltı */
export function sfxBoxOpen() {
  if (!ctx) return;
  const t = now();
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
    tone(f, t + i * 0.07, 0.22, "sine", 0.16)
  );
  tone(261.6, t, 0.5, "triangle", 0.1, 523.25);
  noise(t + 0.05, 0.4, 0.05, "highpass", 3000, 9000);
}

/** Coin parlama sesi */
export function sfxCoin() {
  if (!ctx) return;
  const t = now() + 0.32;
  tone(1318.5, t, 0.09, "square", 0.09);
  tone(1760, t + 0.09, 0.14, "square", 0.08);
}

/** Dash başlangıç: whoosh */
export function sfxWhoosh() {
  if (!ctx) return;
  const t = now();
  noise(t, 0.55, 0.16, "bandpass", 400, 3200);
  tone(180, t, 0.5, "sawtooth", 0.05, 640);
}

/** Patlama */
export function sfxBoom() {
  if (!ctx) return;
  const t = now();
  noise(t, 0.7, 0.4, "lowpass", 2600, 120);
  tone(150, t, 0.65, "sine", 0.4, 38);
  tone(90, t + 0.03, 0.5, "triangle", 0.25, 30);
}
