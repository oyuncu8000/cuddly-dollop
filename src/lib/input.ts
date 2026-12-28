// Paylaşılan giriş durumu (klavye + joystick + kamera sürükleme).
// Tek bir modül objesi: React re-render'ı tetiklemeden her karede okunur.

export const input = {
  // Hareyet ekseni: mx sağ(+), my ileri(+). Klavye + joystick birleşimi.
  mx: 0,
  my: 0,
  mag: 0, // toplam büyüklük 0..1

  // Joystick (ham)
  joyX: 0,
  joyY: 0,

  // Kamera sürükleme deltaları — Player her karede tüketir
  camDx: 0,
  camDy: 0,

  // Tekerlek zoom — Player her karede tüketir
  zoom: 0,

  keys: new Set<string>(),
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function updateAxes() {
  const k = input.keys;
  const kx =
    (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) -
    (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
  const ky =
    (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) -
    (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);

  input.mx = clamp(kx + input.joyX, -1, 1);
  input.my = clamp(ky + input.joyY, -1, 1);
  input.mag = Math.min(1, Math.hypot(input.mx, input.my));
}
