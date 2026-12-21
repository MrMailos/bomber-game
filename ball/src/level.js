// Описание арены. Всё в метрах, y направлен вверх. Правьте этот файл, чтобы менять уровень.
export const BALL_R = 0.6;
export const FLAT = 28;            // половина ровного пола
const BANK_R = 6, BANK_ANGLE = 1.13; // радиус и угол закруглённого борта

const arc = (r, angle, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = angle * i / n;
  return [r * Math.sin(a), r * (1 - Math.cos(a))];
});
const bank = arc(BANK_R, BANK_ANGLE, 9);
export const OUTER = FLAT + bank.at(-1)[0];
const kicker = arc(11, 0.6, 7);    // плавный вылет под ~34°
const waves = Array.from({ length: 25 }, (_, i) => [i * 16 / 24 - 8, 0.55 * (1 - Math.cos(i / 24 * Math.PI * 4))]);

// profile: точки [длина, высота], вытянутые на ширину 2*hw и повёрнутые на yaw
export const profiles = [
  { points: bank, hw: OUTER, at: [FLAT, 0, 0], yaw: 0, color: 'bank' },
  { points: bank, hw: OUTER, at: [-FLAT, 0, 0], yaw: Math.PI, color: 'bank' },
  { points: bank, hw: OUTER, at: [0, 0, FLAT], yaw: -Math.PI / 2, color: 'bank' },
  { points: bank, hw: OUTER, at: [0, 0, -FLAT], yaw: Math.PI / 2, color: 'bank' },
  { points: [[-12, 0], [-4, 4], [4, 4], [12, 0]], hw: 4, at: [0, 0, 0], yaw: 0, color: 'ramp' },
  { points: kicker, hw: 2.5, at: [-12, 0, -25], yaw: 0, color: 'kick' },
  { points: [[0, 2.2], [9, 0]], hw: 2.5, at: [5, 0, -25], yaw: 0, color: 'ramp' },
  { points: kicker, hw: 2, at: [24, 0, 3], yaw: Math.PI / 2, color: 'kick' },
  { points: waves, hw: 2.2, at: [17, 0, 1], yaw: Math.PI / 2, color: 'ramp' },
];

// boxes: центр и полный размер
export const boxes = [
  { at: [-18, 4.75, -18], size: [7, 0.5, 6], color: 'deck' },
  { at: [18, 4.75, -18], size: [7, 0.5, 6], color: 'deck' },
  { at: [0, 4.8, -18], size: [29.2, 0.4, 2.2], color: 'plank' },
  ...[-18, 18].map(x => ({ at: [x, 2.25, -18], size: [1.4, 4.5, 1.4], color: 'post' })),
  // стенки над бортами
  ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => ({
    at: [x * (OUTER + 0.5), 5, z * (OUTER + 0.5)],
    size: x ? [1, 10, 2 * OUTER + 2] : [2 * OUTER + 2, 10, 1], color: 'glass',
  })),
];

// трамплины-батуты: минимальная скорость подброса v (м/с)
export const trampolines = [
  { at: [0, 0, 9], r: 2, v: 17 },
  { at: [-18, 0, -9], r: 2, v: 18 },
  { at: [18, 0, -10.5], r: 1.8, v: 18 },
  { at: [-10, 0, 14], r: 1.6, v: 15 },
  { at: [9, 0, 20], r: 1.6, v: 20 },
];

export const boosters = [
  { at: [-19, 0, -25], dir: [1, 0], v: 19 },
  { at: [24, 0, 8], dir: [0, -1], v: 18 },
  { at: [-25, 0, 12], dir: [0, -1], v: 20 },
];

export const bumpers = [
  { at: [-21, 0, -1.5], r: 1, h: 1.6 },
  { at: [-18.5, 0, 3], r: 1, h: 1.6 },
  { at: [-23.5, 0, 3], r: 1, h: 1.6 },
];

export const sweeper = { at: [17, 0.75, 18], length: 10, speed: 1.3 };

const crates = [];
for (let row = 0; row < 4; row++)
  for (let i = 0; i < 4 - row; i++)
    crates.push({ kind: 'crate', at: [-18 + (i - (3 - row) / 2) * 1.25, 0.6 + row * 1.2, 18] });
const pins = [];
for (let row = 0; row < 4; row++)
  for (let i = 0; i <= row; i++)
    pins.push({ kind: 'pin', at: [-6 - row * 1.3, 0.8, 24 + (i - row / 2) * 1.3] });
export const props = [...crates, ...pins, { kind: 'beach', at: [8, 1.5, 14] }];

export const stars = [
  [0, 6.4, 9], [0, 5, 0], [-18, 6, -18], [18, 6, -18], [0, 6, -18], [-1, 4.6, -25],
  [24, 4.4, -7], [-21, 0.9, 1.4], [-18, 0.9, 21], [17, 0.9, 21.2], [17, 2, 1], [-31.6, 3, -6],
];

export const start = [0, BALL_R, 21];
