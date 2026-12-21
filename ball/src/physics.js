// Физика без графики: этот модуль работает и в браузере, и в тестах под Node.
import * as C from 'cannon-es';
import * as L from './level.js';

export const STEP = 1 / 120;
const G = 20, ACCEL = 17, AIR = 0.35, MAX = 17, JUMP = 9.5, PICK = 1.45;
const STATIC = 1, DYNAMIC = 2;

// Режет профиль рампы на выпуклые призмы. Их же рисует графика, поэтому картинка и физика совпадают.
export function prisms({ points, hw }) {
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [x0, h0] = points[i], [x1, h1] = points[i + 1];
    if (h0 < 1e-3 && h1 < 1e-3) continue;
    const v = [[x0, 0, -hw], [x1, 0, -hw], [x1, 0, hw], [x0, 0, hw],
      [x0, h0, -hw], [x1, h1, -hw], [x1, h1, hw], [x0, h0, hw]];
    const map = [0, 1, 2, 3, h0 < 1e-3 ? 0 : 4, h1 < 1e-3 ? 1 : 5, h1 < 1e-3 ? 2 : 6, h0 < 1e-3 ? 3 : 7];
    const used = [...new Set(map)];
    const faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [3, 2, 6, 7], [1, 5, 6, 2], [0, 3, 7, 4]]
      .map(f => [...new Set(f.map(k => map[k]))].map(k => used.indexOf(k)))
      .filter(f => f.length > 2);
    out.push({ verts: used.map(k => v[k]), faces });
  }
  return out;
}

export class Arena {
  constructor() {
    const w = this.world = new C.World({ gravity: new C.Vec3(0, -G, 0), allowSleep: true });
    w.broadphase = new C.SAPBroadphase(w);
    w.solver.iterations = 14;
    const mGround = this.mGround = new C.Material('ground');
    const mBall = new C.Material('ball');
    const mProp = new C.Material('prop');
    const pair = (a, b, friction, restitution) =>
      w.addContactMaterial(new C.ContactMaterial(a, b, { friction, restitution, contactEquationRelaxation: 3 }));
    pair(mBall, mGround, 0.9, 0.5);
    pair(mBall, mProp, 0.2, 0.6);
    pair(mProp, mGround, 0.3, 0.45);
    pair(mProp, mProp, 0.25, 0.35);

    const fixed = (opts = {}) => {
      const b = new C.Body({ mass: 0, material: mGround, collisionFilterGroup: STATIC, ...opts });
      w.addBody(b);
      return b;
    };
    const floor = fixed({ shape: new C.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);

    for (const p of L.profiles) {
      const b = new C.Body({ mass: 0, material: mGround, collisionFilterGroup: STATIC, position: new C.Vec3(...p.at) });
      b.quaternion.setFromEuler(0, p.yaw, 0);
      for (const { verts, faces } of prisms(p)) {
        const c = [0, 1, 2].map(k => verts.reduce((s, v) => s + v[k], 0) / verts.length);
        b.addShape(new C.ConvexPolyhedron({
          vertices: verts.map(v => new C.Vec3(v[0] - c[0], v[1] - c[1], v[2] - c[2])), faces,
        }), new C.Vec3(...c));
      }
      w.addBody(b);
    }
    for (const b of L.boxes)
      fixed({ shape: new C.Box(new C.Vec3(...b.size.map(s => s / 2))), position: new C.Vec3(...b.at) });
    for (const b of L.bumpers)
      fixed({ shape: new C.Cylinder(b.r, b.r, b.h, 20), position: new C.Vec3(b.at[0], b.h / 2, b.at[2]) }).bumper = b;

    const s = L.sweeper;
    this.sweeper = new C.Body({
      type: C.Body.KINEMATIC, material: mProp, collisionFilterGroup: DYNAMIC, position: new C.Vec3(...s.at),
      shape: new C.Box(new C.Vec3(s.length / 2, 0.35, 0.3)), angularVelocity: new C.Vec3(0, s.speed, 0),
    });
    this.sweeper.allowSleep = false;
    w.addBody(this.sweeper);

    this.props = L.props.map(p => {
      const shape = p.kind === 'crate' ? new C.Box(new C.Vec3(0.6, 0.6, 0.6))
        : p.kind === 'pin' ? new C.Cylinder(0.22, 0.34, 1.6, 10) : new C.Sphere(1.5);
      const b = new C.Body({
        mass: { crate: 0.12, pin: 0.06, beach: 0.3 }[p.kind], material: mProp, shape,
        collisionFilterGroup: DYNAMIC, linearDamping: p.kind === 'beach' ? 0.3 : 0.05, angularDamping: 0.1,
        sleepSpeedLimit: 0.25, sleepTimeLimit: 0.4,
      });
      b.kind = p.kind;
      b.home = p.at;
      b.lift = 0;
      w.addBody(b);
      return b;
    });

    this.ball = new C.Body({
      mass: 3, material: mBall, shape: new C.Sphere(L.BALL_R), collisionFilterGroup: DYNAMIC,
      linearDamping: 0.06, angularDamping: 0.08, allowSleep: false,
    });
    w.addBody(this.ball);
    this.ball.addEventListener('collide', e => {
      const hit = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (e.body.kind && hit > 1) this.struck.push([e.body, hit]);
      if (e.body.bumper) this.kicked = e.body.bumper;
      else if (hit > 1.5) this.emit('hit', { power: hit, soft: e.body.mass > 0 });
    });
    this.events = [];
    this.struck = [];
    this.prev = new C.Vec3();
    this.reset();
  }

  emit(type, data) { this.events.push({ type, ...data }); }

  reset() {
    this.taken = L.stars.map(() => false);
    this.count = 0;
    this.time = 0;
    this.running = false;
    this.won = false;
    for (const b of this.props) {
      b.position.set(...b.home);
      b.quaternion.set(0, 0, 0, 1);
      b.velocity.setZero();
      b.angularVelocity.setZero();
      b.updateAABB(); // иначе у спящего тела остаются границы из начала координат и мяч проходит сквозь него
      b.sleep();
    }
    this.respawn();
  }

  respawn() {
    const b = this.ball;
    b.position.set(...L.start);
    b.quaternion.set(0, 0, 0, 1);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    this.prev.copy(b.position);
    this.normal = null;
    this.air = 0;
    this.kicked = null;
    this.jumpBuffer = 0;
    this.boosted = 0;
  }

  jump() { this.jumpBuffer = 0.12; }

  // input: x, z — желаемое направление в мировых осях, длина до 1
  step(input) {
    const b = this.ball, v = b.velocity;
    this.prev.copy(b.position);
    let { x, z } = input;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    if (len > 0.05 || this.jumpBuffer > 0) this.running = true;

    // Тянем мяч за центр, а катиться его заставляет трение о поверхность
    if (len > 0.05) {
      const along = (v.x * x + v.z * z) / Math.min(len, 1);
      const back = along < 0 ? 1.6 : Math.max(0, 1 - along / MAX);
      const f = b.mass * ACCEL * back * (this.air < 0.1 ? 1 : AIR);
      b.applyForce(new C.Vec3(x * f, 0, z * f));
    }

    this.jumpBuffer -= STEP;
    if (this.jumpBuffer > 0 && this.air < 0.1 && this.normal) {
      const n = this.normal;
      v.x += n.x * JUMP * 0.6;
      v.z += n.z * JUMP * 0.6;
      v.y = Math.max(v.y, 0) + JUMP * (0.4 + 0.6 * n.y);
      this.jumpBuffer = 0;
      this.air = 1;
      this.normal = null;
      this.emit('jump');
    }

    const vx = v.x, vz = v.z;
    this.world.step(STEP);
    this.plough(vx, vz);

    // Опора: ищем контакт, нормаль которого смотрит вверх
    this.air += STEP;
    for (const c of this.world.contacts) {
      if (c.bi !== b && c.bj !== b) continue;
      const k = c.bi === b ? -1 : 1;
      if (c.ni.y * k > 0.35 && v.dot(c.ni) * k < 4) {
        this.normal = { x: c.ni.x * k, y: c.ni.y * k, z: c.ni.z * k };
        this.air = 0;
      }
    }

    // Удар ниже центра подкидывает лёгкий предмет, а вся группа просыпается, чтобы ничего не зависло в воздухе
    for (const [q, hit] of this.struck.splice(0)) {
      for (const o of this.props) if (o.kind === q.kind) o.wakeUp();
      if (q.kind === 'beach' || q.lift > 0) continue;
      q.lift = 0.3;
      const k = Math.min(hit, 16), dx = q.position.x - b.position.x, dz = q.position.z - b.position.z, d = Math.hypot(dx, dz) || 1;
      q.velocity.x += dx / d * k * 0.35;
      q.velocity.z += dz / d * k * 0.35;
      q.velocity.y += k * (q.kind === 'pin' ? 0.9 : 0.62);
      q.angularVelocity.x += dz / d * k * 0.8;
      q.angularVelocity.z -= dx / d * k * 0.8;
    }
    for (const q of this.props) {
      q.lift -= STEP;
      const sp = q.velocity.length();
      if (sp > 22) q.velocity.scale(22 / sp, q.velocity); // чтобы не пробивали стены
    }

    if (this.kicked) {
      const p = this.kicked.at, dx = b.position.x - p[0], dz = b.position.z - p[2], d = Math.hypot(dx, dz) || 1;
      if (b.position.y < this.kicked.h + 0.2) {
        v.x = dx / d * 14; v.z = dz / d * 14; v.y = Math.max(v.y, 3);
        this.emit('bumper', { at: p });
      }
      this.kicked = null;
    }

    L.trampolines.forEach((t, i) => {
      const dx = b.position.x - t.at[0], dz = b.position.z - t.at[2];
      if (dx * dx + dz * dz < t.r * t.r && b.position.y < t.at[1] + L.BALL_R + 0.12 && v.y < 8) {
        v.y = t.v;
        this.air = 1;
        this.normal = null;
        this.emit('tramp', { i });
      }
    });

    this.boosted -= STEP;
    L.boosters.forEach((t, i) => {
      const dx = b.position.x - t.at[0], dz = b.position.z - t.at[2];
      if (Math.abs(dx) < 1.7 && Math.abs(dz) < 1.7 && b.position.y < 1) {
        const [ux, uz] = t.dir, along = v.x * ux + v.z * uz;
        if (along < t.v) {
          v.x = ux * t.v; v.z = uz * t.v;
          b.angularVelocity.set(uz * t.v / L.BALL_R, 0, -ux * t.v / L.BALL_R);
          if (this.boosted <= 0) this.emit('boost', { i });
          this.boosted = 0.4; // один звук на проезд, а не на каждый шаг
        }
      }
    });

    if (this.running && !this.won) this.time += STEP;
    L.stars.forEach((s, i) => {
      if (this.taken[i]) return;
      const p = b.position;
      if ((p.x - s[0]) ** 2 + (p.y - s[1]) ** 2 + (p.z - s[2]) ** 2 > PICK * PICK) return;
      this.taken[i] = true;
      this.count++;
      this.emit('star', { i, count: this.count });
      if (this.count === L.stars.length) { this.won = true; this.emit('win'); }
    });

    const p = b.position, lim = L.OUTER + 1;
    if (Math.abs(p.x) > lim || Math.abs(p.z) > lim || p.y < -2) { this.respawn(); this.emit('respawn'); }
  }

  // Движок теряет импульс на куче мелких тел, и мяч вязнет в ящиках, которые в десятки раз легче.
  // Поэтому оставляем лишь малую часть их обратного толчка, если мяч не упёрся в стену или рампу.
  plough(vx, vz) {
    const b = this.ball;
    let light = false;
    for (const c of this.world.contacts) {
      if (c.bi !== b && c.bj !== b) continue;
      const other = c.bi === b ? c.bj : c.bi;
      if (other.kind === 'crate' || other.kind === 'pin') light = true;
      else if (Math.abs(c.ni.y) < 0.9) return;
    }
    if (!light) return;
    b.velocity.x = vx + (b.velocity.x - vx) * 0.12;
    b.velocity.z = vz + (b.velocity.z - vz) * 0.12;
  }

  // Камера не должна уходить сквозь рампы: доля отрезка до первого препятствия
  clear(from, to) {
    const r = new C.RaycastResult(), a = new C.Vec3(...from), z = new C.Vec3(...to);
    this.world.raycastClosest(a, z, { collisionFilterMask: STATIC, skipBackfaces: true }, r);
    return r.hasHit ? r.distance / a.distanceTo(z) : 1;
  }
}
