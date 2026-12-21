// Графика: строит сцену по тем же данным, что и физика.
import * as T from 'three';
import * as L from './level.js';
import { prisms } from './physics.js';

const COL = { bank: 0x566a8f, ramp: 0x6f86ab, kick: 0x6f86ab, deck: 0xe3dccd, plank: 0xe3dccd, post: 0x566a8f };
const SUN = 0xd8b96f, TEAL = 0x74a698, RED = 0xb0675f;

const paint = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const floorTexture = () => paint(2048, 2048, (g, s) => {
  const k = s / (2 * L.OUTER), m = v => s / 2 + v * k;
  g.fillStyle = '#b98570'; g.fillRect(0, 0, s, s);
  g.fillStyle = '#b17d68';
  for (let i = 0; i < 17; i++) for (let j = i % 2; j < 17; j += 2) g.fillRect(i * s / 17, j * s / 17, s / 17, s / 17);
  g.strokeStyle = '#e9dfce'; g.lineWidth = 0.22 * k;
  const ring = (x, z, r) => { g.beginPath(); g.arc(m(x), m(z), r * k, 0, 7); g.stroke(); };
  g.strokeRect(m(-27), m(-27), 54 * k, 54 * k);
  ring(0, 0, 14.5);
  L.trampolines.forEach(t => ring(t.at[0], t.at[2], t.r + 1));
  ring(L.sweeper.at[0], L.sweeper.at[2], L.sweeper.length / 2 + 0.7);
  g.fillStyle = '#cfae72'; g.beginPath(); g.arc(m(0), m(21), 2.2 * k, 0, 7); g.fill(); ring(0, 21, 2.2);
});

const ballTexture = () => paint(1024, 512, (g, w, h) => {
  const c = ['#f3ede1', '#b8695e', '#f3ede1', '#d8b96f', '#f3ede1', '#6f9aa6'];
  c.forEach((f, i) => { g.fillStyle = f; g.fillRect(i * w / 6, 0, w / 6 + 1, h); });
  g.fillStyle = '#3d4a66'; g.fillRect(0, h * 0.47, w, h * 0.06);
  g.fillRect(0, 0, w, h * 0.09); g.fillRect(0, h * 0.91, w, h * 0.09);
});

const arrows = () => paint(256, 256, g => {
  g.fillStyle = '#74a698'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#e8f0ea'; g.lineWidth = 26; g.lineJoin = 'round';
  for (const x of [40, 125, 210]) { g.beginPath(); g.moveTo(x - 25, 50); g.lineTo(x + 25, 128); g.lineTo(x - 25, 206); g.stroke(); }
});

const starShape = () => {
  const s = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.28 : 0.62, a = i * Math.PI / 5 + Math.PI / 2;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new T.ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).translate(0, 0, -0.08);
};

export class View {
  constructor(canvas, arena) {
    this.arena = arena;
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFSoftShadowMap;
    this.ratio = Math.min(devicePixelRatio, 2);
    const s = this.scene = new T.Scene();
    s.fog = new T.Fog(0xd3dedd, 70, 190);
    this.camera = new T.PerspectiveCamera(60, 1, 0.1, 400);

    s.add(new T.HemisphereLight(0xe9f0f1, 0xb59a8a, 1.7));
    const sun = this.sun = new T.DirectionalLight(0xfff3e0, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 110 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    s.add(sun, sun.target);

    this.mat = c => new T.MeshStandardMaterial({ color: c, roughness: 0.62 });
    const add = (geo, mat, x = 0, y = 0, z = 0, cast = true) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast; m.receiveShadow = true;
      s.add(m);
      return m;
    };
    this.add = add;

    // Небо, дальняя земля, облака
    const sky = add(new T.SphereGeometry(200, 24, 16), new T.MeshBasicMaterial({
      side: T.BackSide, fog: false,
      map: paint(4, 256, g => {
        const q = g.createLinearGradient(0, 0, 0, 256);
        q.addColorStop(0, '#8fb0bd'); q.addColorStop(0.42, '#c3d6d8'); q.addColorStop(0.5, '#ece3d2');
        g.fillStyle = q; g.fillRect(0, 0, 4, 256);
      }),
    }), 0, 0, 0, false);
    sky.receiveShadow = false;
    add(new T.CircleGeometry(200, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0xd6c6a8, roughness: 1 }), 0, -0.3, 0, false);
    const puff = new T.IcosahedronGeometry(1, 2), white = new T.MeshBasicMaterial({ color: 0xffffff, fog: false });
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + 0.3, d = 120 + i % 3 * 15;
      for (let j = 0; j < 4; j++) {
        const m = new T.Mesh(puff, white);
        m.scale.set(9 - j, 3.4 - j * 0.3, 5);
        m.position.set(Math.cos(a) * d + j * 6 - 9, 34 + i % 4 * 9 + j % 2 * 2, Math.sin(a) * d);
        s.add(m);
      }
    }

    const floor = add(new T.PlaneGeometry(2 * L.OUTER, 2 * L.OUTER).rotateX(-Math.PI / 2),
      new T.MeshStandardMaterial({ map: floorTexture(), roughness: 0.75 }), 0, 0, 0, false);
    floor.receiveShadow = true;

    const lip = new T.MeshStandardMaterial({ color: 0xefe7d8, roughness: 0.5 });
    for (const p of L.profiles) {
      const pos = [];
      for (const { verts, faces } of prisms(p))
        for (const f of faces) for (let i = 1; i + 1 < f.length; i++) pos.push(...verts[f[0]], ...verts[f[i]], ...verts[f[i + 1]]);
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const m = add(g, this.mat(COL[p.color]), ...p.at, p.color !== 'bank');
      m.rotation.y = p.yaw;
      // светлая кромка на вершине рампы и борта
      const tops = p.color === 'kick' || p.color === 'bank' ? [p.points.at(-1)] : p.color === 'ramp' && p.points[1][1] > 3 ? [p.points[1], p.points[2]] : [];
      for (const [x, h] of tops) {
        const e = new T.Mesh(new T.BoxGeometry(0.16, 0.05, p.hw * 2), lip);
        e.position.set(x - 0.05, h + 0.01, 0);
        m.add(e);
      }
    }

    const glass = new T.MeshStandardMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.16, depthWrite: false });
    for (const b of L.boxes) {
      const isGlass = b.color === 'glass';
      const m = add(new T.BoxGeometry(...b.size), isGlass ? glass : this.mat(COL[b.color]), ...b.at, !isGlass);
      if (isGlass) {
        m.receiveShadow = false;
        add(new T.BoxGeometry(b.size[0], 0.35, b.size[2]), this.mat(SUN), b.at[0], 10.1, b.at[2], false);
      }
    }

    // Батуты
    this.tramps = L.trampolines.map(t => {
      const [x, y, z] = t.at;
      const rim = add(new T.TorusGeometry(t.r, 0.16, 10, 40).rotateX(Math.PI / 2), this.mat(0xefe7d8), x, y + 0.04, z);
      rim.castShadow = false;
      const m = add(new T.CylinderGeometry(t.r, t.r, 0.08, 40), this.mat(SUN), x, y + 0.03, z, false);
      const dot = new T.Mesh(new T.RingGeometry(t.r * 0.35, t.r * 0.5, 32).rotateX(-Math.PI / 2), this.mat(RED));
      dot.position.y = 0.05;
      m.add(dot);
      m.userData = { y: y + 0.03, t: 9 };
      return m;
    });

    this.arrow = arrows();
    this.arrow.wrapS = T.RepeatWrapping;
    for (const b of L.boosters)
      add(new T.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: this.arrow, roughness: 0.4 }),
        b.at[0], 0.02, b.at[2], false).rotation.y = Math.atan2(-b.dir[1], b.dir[0]);

    this.bumpers = L.bumpers.map(b => {
      const m = add(new T.CylinderGeometry(b.r, b.r, b.h, 28), this.mat(RED), b.at[0], b.h / 2, b.at[2]);
      const cap = new T.Mesh(new T.CylinderGeometry(b.r * 1.08, b.r * 1.08, 0.25, 28), lip);
      cap.position.y = b.h / 2 - 0.1;
      cap.castShadow = true;
      m.add(cap);
      return m;
    });

    const [sx, , sz] = L.sweeper.at;
    add(new T.CylinderGeometry(0.55, 0.7, 1.4, 24), this.mat(0x566a8f), sx, 0.7, sz);
    this.sweeper = add(new T.BoxGeometry(L.sweeper.length, 0.7, 0.6), new T.MeshStandardMaterial({
      map: paint(512, 32, g => { for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#e9dfce' : '#b0675f'; g.fillRect(i * 51.2, 0, 52, 32); } }), roughness: 0.5,
    }));

    const crateTex = paint(128, 128, g => {
      g.fillStyle = '#c9aa80'; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = '#94724f'; g.lineWidth = 14; g.strokeRect(7, 7, 114, 114);
      g.lineWidth = 10; g.beginPath(); g.moveTo(10, 10); g.lineTo(118, 118); g.stroke();
    });
    const geo = {
      crate: [new T.BoxGeometry(1.2, 1.2, 1.2), new T.MeshStandardMaterial({ map: crateTex, roughness: 0.8 })],
      pin: [new T.LatheGeometry([[0, -0.8], [0.26, -0.8], [0.34, -0.35], [0.16, 0.3], [0.21, 0.6], [0.13, 0.78], [0, 0.82]].map(p => new T.Vector2(...p)), 18), this.mat(0xf3ede1)],
      beach: [new T.SphereGeometry(1.5, 32, 20), new T.MeshStandardMaterial({ map: ballTexture(), roughness: 0.4 })],
    };
    this.props = arena.props.map(b => {
      const m = add(...geo[b.kind]);
      if (b.kind === 'pin') {
        const band = new T.Mesh(new T.CylinderGeometry(0.19, 0.2, 0.12, 16), this.mat(RED));
        band.position.y = 0.3;
        m.add(band);
      }
      return m;
    });

    this.ball = add(new T.SphereGeometry(L.BALL_R, 48, 32), new T.MeshStandardMaterial({ map: ballTexture(), roughness: 0.32 }));

    const sg = starShape(), sm = new T.MeshStandardMaterial({ color: 0xf0dfa8, emissive: 0xc99a3c, emissiveIntensity: 0.75, roughness: 0.3 });
    this.stars = L.stars.map(p => add(sg, sm, ...p));

    // Метка под мячом в полёте: видно, куда он упадёт
    this.mark = add(new T.RingGeometry(0.5, 0.68, 32).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }), 0, 0, 0, false);

    this.bits = new T.InstancedMesh(new T.TetrahedronGeometry(0.13), new T.MeshBasicMaterial({ color: 0xffffff }), 160);
    this.bits.frustumCulled = false;
    s.add(this.bits);
    this.bit = Array.from({ length: 160 }, () => ({ p: new T.Vector3(), v: new T.Vector3(), life: 0 }));
    this.next = 0;
    this.tmp = new T.Object3D();
    this.tint = new T.Color();
    this.look = new T.Vector3(...L.start);
    this.dist = 8;
    this.slow = 0;
    this.size();
  }

  size() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 72 : 58;
    this.camera.updateProjectionMatrix();
  }

  burst(x, y, z, n, color, power = 6) {
    for (let i = 0; i < n; i++) {
      const k = this.next = (this.next + 1) % this.bit.length, b = this.bit[k];
      b.p.set(x, y, z);
      b.v.set(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).multiplyScalar(power * 2);
      b.life = 0.5 + Math.random() * 0.4;
      this.bits.setColorAt(k, this.tint.set(color));
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
  }

  draw(dt, alpha, yaw, pitch, now) {
    const a = this.arena, b = a.ball, p = this.ball.position;
    p.set(
      a.prev.x + (b.position.x - a.prev.x) * alpha,
      a.prev.y + (b.position.y - a.prev.y) * alpha,
      a.prev.z + (b.position.z - a.prev.z) * alpha);
    this.ball.quaternion.copy(b.quaternion);
    a.props.forEach((q, i) => { this.props[i].position.copy(q.position); this.props[i].quaternion.copy(q.quaternion); });
    this.sweeper.position.copy(a.sweeper.position);
    this.sweeper.quaternion.copy(a.sweeper.quaternion);
    this.stars.forEach((m, i) => {
      m.visible = !a.taken[i];
      m.rotation.y = now * 2 + i;
      m.position.y = L.stars[i][1] + Math.sin(now * 2.4 + i) * 0.12;
    });
    this.tramps.forEach(m => {
      const u = m.userData;
      u.t += dt;
      m.position.y = u.y + (u.t < 1 ? Math.sin(u.t * 32) * 0.22 * Math.exp(-u.t * 5) + 0.05 : 0);
    });
    this.bumpers.forEach(m => m.scale.setScalar(1 + (m.scale.x - 1) * Math.exp(-dt * 9)));
    this.arrow.offset.x = -(now * 0.6) % 1;

    this.mark.visible = a.air > 0.15;
    if (this.mark.visible) {
      const f = a.clear([p.x, p.y, p.z], [p.x, p.y - 30, p.z]);
      this.mark.position.set(p.x, p.y - 30 * f + 0.06, p.z);
    }

    this.bit.forEach((q, i) => {
      q.life -= dt;
      if (q.life > 0) { q.v.y -= 16 * dt; q.p.addScaledVector(q.v, dt); }
      this.tmp.position.copy(q.p);
      this.tmp.rotation.set(q.life * 9, q.life * 7, 0);
      this.tmp.scale.setScalar(Math.max(0, Math.min(1, q.life * 2.5)));
      this.tmp.updateMatrix();
      this.bits.setMatrixAt(i, this.tmp.matrix);
    });
    this.bits.instanceMatrix.needsUpdate = true;

    // Камера: плавно следует и не проходит сквозь рампы
    if (this.look.distanceToSquared(p) > 150) this.look.copy(p);
    this.look.x = p.x; this.look.z = p.z;
    this.look.y += (p.y - this.look.y) * (1 - Math.exp(-dt * 9));
    const speed = Math.hypot(b.velocity.x, b.velocity.z), full = 8 + speed * 0.13;
    const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const eye = [this.look.x, this.look.y + 0.9, this.look.z];
    const free = a.clear(eye, eye.map((v, i) => v + dir[i] * (full + 0.5)));
    const want = Math.max(1.6, Math.min(full, free * (full + 0.5) - 0.5));
    this.dist += (want - this.dist) * (1 - Math.exp(-dt * (want < this.dist ? 22 : 3)));
    this.camera.position.set(...eye.map((v, i) => v + dir[i] * this.dist));
    this.camera.position.y = Math.max(0.4, this.camera.position.y);
    this.camera.lookAt(...eye);

    this.sun.target.position.copy(p);
    this.sun.position.set(p.x + 22, p.y + 42, p.z + 16);
    this.renderer.render(this.scene, this.camera);

    // На слабом телефоне снижаем чёткость, чтобы игра шла ровно
    this.slow = dt > 0.026 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 60 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.5); this.slow = 0; this.size(); }
  }
}
