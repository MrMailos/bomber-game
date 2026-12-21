import { Arena, STEP } from './physics.js';
import { View } from './view.js';
import { stars } from './level.js';
import * as audio from './audio.js';

const $ = id => document.getElementById(id);
const arena = new Arena(), view = new View($('view'), arena);
const BEST = 'ball-arena-best';
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let best = 0, playing = false, yaw = 0, pitch = 0.42, touched = -9, now = 0, acc = 0;
try { best = +localStorage.getItem(BEST) || 0; } catch {}

const time = t => `${Math.floor(t / 60)}:${(Math.floor(t % 60 * 10) / 10).toFixed(1).padStart(4, '0')}`;
const TOUCH = 'Слева джойстик, справа прыжок. Проведите пальцем по экрану справа, чтобы повернуть камеру.';
const KEYS = 'WASD или стрелки: катиться. Пробел: прыжок. Мышь с зажатой кнопкой: камера. R: заново.';
const device = keys => { document.body.classList.toggle('keys', keys); $('how').textContent = keys ? KEYS : TOUCH; };
device(!matchMedia('(pointer: coarse)').matches);
$('all').textContent = stars.length;

let toastTimer;
const toast = s => {
  $('toast').textContent = s;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 1400);
};

function restart() {
  arena.reset();
  arena.events.length = 0;
  yaw = 0; pitch = 0.42;
  $('panel').hidden = true;
  playing = true;
}
function win() {
  const t = arena.time, record = !best || t < best;
  if (record) { best = t; try { localStorage.setItem(BEST, t); } catch {} }
  setTimeout(() => {
    if (!arena.won) return;
    playing = false;
    $('title').textContent = record ? 'Новый рекорд!' : 'Все звёзды собраны!';
    $('text').textContent = `Ваше время ${time(t)}. Лучшее ${time(best)}.`;
    $('legend').hidden = $('how').hidden = true;
    $('go').textContent = 'Ещё раз';
    $('panel').hidden = false;
  }, 1300);
}

// Управление
const keys = new Set();
const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey) return;
  if (!playing) return;
  if (MOVE[e.code] || e.code === 'Space') { e.preventDefault(); device(true); audio.wake(); }
  if (e.code === 'Space' && !e.repeat) arena.jump();
  if (e.code === 'KeyR') restart();
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); release(); });

const stick = { id: null, x: 0, z: 0, ox: 0, oy: 0 }, cam = { id: null, x: 0, y: 0 };
const R = 52;
function release() {
  stick.id = cam.id = null;
  stick.x = stick.z = 0;
  $('knob').style.transform = $('stick').style.cssText = '';
}
$('view').addEventListener('pointerdown', e => {
  audio.wake();
  if (!playing) return;
  try { $('view').setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType !== 'mouse') device(false);
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.5 && stick.id === null) {
    Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY });
    $('stick').style.cssText = `left:${e.clientX - 58}px;top:${e.clientY - 58}px;bottom:auto`;
  } else if (cam.id === null) Object.assign(cam, { id: e.pointerId, x: e.clientX, y: e.clientY });
});
$('view').addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    let dx = (e.clientX - stick.ox) / R, dy = (e.clientY - stick.oy) / R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    stick.x = dx; stick.z = dy;
    $('knob').style.transform = `translate(${dx * R}px,${dy * R}px)`;
  } else if (e.pointerId === cam.id) {
    yaw -= (e.clientX - cam.x) * 0.006;
    pitch = Math.max(0.08, Math.min(1.3, pitch + (e.clientY - cam.y) * 0.005));
    cam.x = e.clientX; cam.y = e.clientY;
    touched = now;
  }
});
const up = e => {
  if (e.pointerId === stick.id) {
    stick.id = null; stick.x = stick.z = 0;
    $('knob').style.transform = $('stick').style.cssText = '';
  }
  if (e.pointerId === cam.id) cam.id = null;
};
$('view').addEventListener('pointerup', up);
$('view').addEventListener('pointercancel', up);
document.addEventListener('contextmenu', e => e.preventDefault());

$('jump').addEventListener('pointerdown', e => { e.preventDefault(); audio.wake(); if (playing) arena.jump(); });
$('go').addEventListener('click', () => { audio.wake(); restart(); $('go').blur(); });
$('again').addEventListener('click', () => { restart(); $('again').blur(); });
let quiet = false;
$('mute').addEventListener('click', () => {
  quiet = !quiet;
  audio.wake(); audio.mute(quiet);
  $('waves').setAttribute('d', quiet ? 'M17 9l5 6M22 9l-5 6' : 'M17 9q2 3 0 6M20 6q4 6 0 12');
  $('mute').blur();
});
addEventListener('resize', () => view.size());

function react(e) {
  const p = arena.ball.position;
  audio.play[e.type]?.(e);
  if (e.type === 'star') { view.burst(p.x, p.y, p.z, 26, 0xffd23f); toast(`Звезда ${e.count} из ${stars.length}`); }
  if (e.type === 'tramp') { view.tramps[e.i].userData.t = 0; view.burst(p.x, 0.2, p.z, 10, 0xffffff, 4); }
  if (e.type === 'bumper') view.bumpers.find(m => m.position.x === e.at[0] && m.position.z === e.at[2])?.scale.setScalar(1.18);
  if (e.type === 'hit' && e.power > 9) view.burst(p.x, p.y - 0.5, p.z, 8, 0xf6c9a8, 3);
  if (e.type === 'boost') view.burst(p.x, 0.3, p.z, 10, 0x7ff0d8, 4);
  if (e.type === 'win') win();
}

function input() {
  let x = stick.x, z = stick.z;
  for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; z += MOVE[k][1]; }
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return { x: x * c + z * s, z: -x * s + z * c, side: x };
}

let last = performance.now();
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
  last = t;
  now += dt;
  if (playing) {
    const i = input();
    acc += dt;
    while (acc >= STEP) { arena.step(i); acc -= STEP; }
    // Камера сама разворачивается по ходу движения, если её не трогают
    const v = arena.ball.velocity, speed = Math.hypot(v.x, v.z);
    if (cam.id === null && now - touched > 1.2 && speed > 2.5) {
      const d = Math.atan2(-v.x, -v.z) - yaw, turn = Math.sin(d) * (Math.cos(d) < -0.3 ? 0.35 : 1);
      yaw += turn * Math.min(1, speed / 10) * 1.5 * dt;
    }
  } else if (!arena.running && !still) yaw = Math.sin(now * 0.25) * 0.5;
  arena.events.splice(0).forEach(react);
  const g = arena.ball.velocity;
  audio.rolling(playing ? Math.hypot(g.x, g.z) : 0, arena.air < 0.08);
  view.draw(dt, playing ? acc / STEP : 1, yaw, pitch, now);
  $('got').textContent = arena.count;
  $('clock').textContent = time(arena.time);
}
requestAnimationFrame(frame);
window.game = { arena, view };
