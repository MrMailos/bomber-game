// Звуки синтезируются на лету, файлов нет.
let ctx, out, roll, rollTone, muted = false;

export function wake() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.5;
      out.connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) d[i] = (last = last * 0.96 + (Math.random() * 2 - 1) * 0.04) * 6;
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      rollTone = ctx.createBiquadFilter();
      roll = ctx.createGain();
      roll.gain.value = 0;
      src.connect(rollTone).connect(roll).connect(out);
      src.start();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
export function mute(v) { muted = v; if (ctx) out.gain.setTargetAtTime(v ? 0 : 0.5, ctx.currentTime, 0.02); }
export function rolling(speed, grounded) {
  if (!ctx) return;
  roll.gain.setTargetAtTime(grounded ? Math.min(0.5, speed * 0.028) : 0, ctx.currentTime, 0.05);
  rollTone.frequency.setTargetAtTime(120 + speed * 45, ctx.currentTime, 0.05);
}
function tone(from, to, time, vol, type = 'sine', delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + time);
}
export const play = {
  hit: e => tone(e.soft ? 320 : 170, 60, 0.13, Math.min(0.8, e.power * 0.05)),
  jump: () => tone(220, 520, 0.14, 0.3),
  tramp: () => { tone(130, 620, 0.32, 0.5, 'triangle'); tone(90, 60, 0.2, 0.5); },
  boost: () => tone(200, 1100, 0.35, 0.16, 'sawtooth'),
  bumper: () => { tone(700, 240, 0.16, 0.35, 'square'); tone(120, 60, 0.12, 0.6); },
  star: e => [0, 4, 7].forEach((n, i) => tone(660 * 2 ** ((n + e.count) / 12), 660 * 2 ** ((n + e.count) / 12), 0.28, 0.28, 'triangle', i * 0.06)),
  win: () => [0, 4, 7, 12, 16].forEach((n, i) => tone(440 * 2 ** (n / 12), 440 * 2 ** (n / 12), 0.6, 0.3, 'triangle', 0.3 + i * 0.12)),
  respawn: () => tone(400, 120, 0.3, 0.3),
};
