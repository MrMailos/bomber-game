import test from 'node:test';
import assert from 'node:assert/strict';
import { Arena, STEP } from '../src/physics.js';
import * as L from '../src/level.js';

const run = (a, sec, input = { x: 0, z: 0 }, each) => {
  for (let t = 0; t < sec; t += STEP) { a.step(typeof input === 'function' ? input(a) : input); each?.(a); }
};
const place = (a, x, y, z, vx = 0, vy = 0, vz = 0) => {
  a.ball.position.set(x, y, z); a.ball.velocity.set(vx, vy, vz); a.ball.angularVelocity.set(vz / 0.6, 0, -vx / 0.6);
};

test('мяч спокойно лежит на месте', () => {
  const a = new Arena(); run(a, 3);
  assert.ok(a.ball.position.distanceTo({ x: 0, y: 0.6, z: 21 }) < 0.05);
});

test('мяч катится без проскальзывания: v = ωr', () => {
  const a = new Arena(); place(a, -10, 0.6, 10.5); run(a, 1, { x: 1, z: 0 });
  const v = a.ball.velocity.x, w = -a.ball.angularVelocity.z * L.BALL_R;
  assert.ok(v > 6, `v=${v}`); assert.ok(Math.abs(v - w) < 0.1 * v, `v=${v} wr=${w}`);
});

test('отскок затухает', () => {
  const a = new Arena(); place(a, 8, 6, 9.5); const peaks = []; let up = false;
  run(a, 4, undefined, () => {
    const vy = a.ball.velocity.y;
    if (up && vy <= 0) peaks.push(a.ball.position.y); up = vy > 0;
  });
  assert.ok(peaks[0] > 1.3 && peaks[0] < 4, `peaks=${peaks}`); assert.ok(peaks[1] < peaks[0]);
});

test('с уклона мяч скатывается сам', () => {
  const a = new Arena(); place(a, 8, 2.7, 0); run(a, 1.5);
  assert.ok(a.ball.position.x > 11);
});

test('батут подбрасывает выше стола', () => {
  const a = new Arena(); place(a, 0, 0.6, 9); let top = 0;
  run(a, 1.5, undefined, () => { top = Math.max(top, a.ball.position.y); });
  assert.ok(top > 6.5 && top < 9, `top=${top}`);
});

test('ускоритель разгоняет и сообщает о себе один раз', () => {
  const a = new Arena(); place(a, 24, 0.6, 11, 0, 0, -5); run(a, 0.6);
  assert.ok(a.ball.velocity.z < -15);
  assert.equal(a.events.filter(e => e.type === 'boost').length, 1);
});

test('пирамида ящиков стоит, пока её не заденут', () => {
  const a = new Arena(); a.props.forEach(b => b.wakeUp()); run(a, 4);
  for (const b of a.props.filter(b => b.kind === 'crate'))
    assert.ok(Math.hypot(b.position.x - b.home[0], b.position.y - b.home[1]) < 0.3);
});

test('при случайном управлении мяч не проваливается и не вылетает', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const a = new Arena(); let inp = { x: 0, z: 0 }, n = 0, lost = 0, vmax = 0;
  run(a, 240, () => inp, () => {
    if (n++ % 90 === 0) { const g = rnd() * 6.283; inp = { x: Math.cos(g), z: Math.sin(g) }; if (rnd() < 0.3) a.jump(); }
    assert.ok(a.ball.position.y > 0.3 && Number.isFinite(a.ball.position.x), `y=${a.ball.position.y}`);
    vmax = Math.max(vmax, a.ball.velocity.length());
    lost += a.events.filter(e => e.type === 'respawn').length; a.events.length = 0;
  });
  assert.equal(lost, 0); assert.ok(vmax < 45, `vmax=${vmax}`);
});

for (const [kind, x, z, vx, vz] of [['crate', -18, 12, 0, 14], ['pin', -1, 24, -14, 0]])
  test(`${kind}: разлетаются от удара и не покидают арену`, () => {
    const a = new Arena(); place(a, x, 0.6, z, vx, 0, vz); let top = 0, after = null;
    const all = a.props.filter(b => b.kind === kind);
    run(a, 4, undefined, () => {
      const p = a.ball.position;
      if (after === null && (kind === 'crate' ? p.z > 20.5 : p.x < -12)) after = a.ball.velocity.length();
      for (const b of all) {
        top = Math.max(top, b.position.y);
        assert.ok(Math.abs(b.position.x) < L.OUTER + 1 && Math.abs(b.position.z) < L.OUTER + 1 && b.position.y > -0.5);
      }
    });
    const moved = all.filter(b => Math.hypot(b.position.x - b.home[0], b.position.z - b.home[2]) > 1.5).length;
    assert.ok(moved >= all.length * 0.5, `сдвинуто ${moved} из ${all.length}`);
    assert.ok(top > 1.9, `высота ${top}`);
    assert.ok(after > 8, `мяч завяз: ${after}`);
  });

// Бот едет по точкам только через те же входы, что и игрок
const drive = (a, pts, limit = 14) => {
  for (const [x, z, speed = 8, tol = 1.2] of pts) {
    let ok = false;
    for (let t = 0; t < limit; t += STEP) {
      const p = a.ball.position, v = a.ball.velocity, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < tol) { ok = true; break; }
      const s = Math.min(speed, 1.5 + d * 1.6);
      a.step({ x: (dx / d * s - v.x) * 0.5, z: (dz / d * s - v.z) * 0.5 });
    }
    if (!ok) return `не доехал до ${x},${z}: ${a.ball.position}`;
  }
  return null;
};
const routes = [
  [[0, 13], [0, 9, 5, 0.6], [0, 6, 5]],
  [[14, 9], [13, 0], [5, 0, 9], [0, 0, 6, 0.8]],
  [[-18, -4], [-18, -9, 6, 1], [-18, -18, 7]],
  [[21.6, 9], [21.4, -5], [18, -6.5, 4, 0.7], [18, -11, 6, 1], [18, -18, 6]],
  [[-18, -4], [-18, -9, 6, 1], [-18, -18, 7], [-14, -18, 3, 0.4], [0, -18, 4, 0.7]],
  [[-14, 6], [-13, -12], [-24, -12], [-24, -25, 5], [-19, -25, 9, 1], [0, -25, 17, 2]],
  [[11, 25.5], [24, 25.5], [24, 18, 6, 0.8], [24, -16, 17, 4]],
  [[-14, 8], [-21, 8, 6], [-21, 1.4, 3, 0.8]],
  [[-13, 21], [-18, 21, 5, 0.8]],
  [[17, 25.5], [17, 21.2, 7, 0.8]],
  [[17, 11.5, 8], [17, 1, 8, 1]],
  [[-14, -6], [-24, -6, 10], [-31.6, -6, 17, 1.2]],
];
routes.forEach((r, i) => test(`звезда ${i + 1} достижима`, () => {
  const a = new Arena();
  const err = drive(a, r);
  run(a, 0.3);
  assert.ok(a.taken[i], err ?? `мимо: ${a.ball.position}, взяты ${a.taken}`);
}));
