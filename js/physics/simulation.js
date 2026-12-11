/*
 * simulation.js — физический мир на Matter.js.
 *
 * Simulation получает КОПИЮ сцены, строит из неё тела и ограничения Matter
 * и шагает фиксированным временным шагом. Конструкция в редакторе при этом
 * не меняется: «Сброс» просто уничтожает объект Simulation.
 *
 * Что добавлено поверх Matter.js (часть — в matter-patches.js):
 *  - тела, соединённые шарниром/сваркой, не сталкиваются друг с другом (попарное исключение);
 *  - верёвка — одностороннее ограничение: тянет, но не толкает;
 *  - мотор на шарнире — регулируемые скорость (об/мин) и мощность (%);
 *  - измерение нагрузки на соединения (Н) и их разрушение при превышении прочности.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;
  const UN = U.UNITS;
  const M = window.Matter;
  const { Engine, Bodies, Body, Composite, Constraint, Vector, Events, Vertices, Query } = M;

  const BASE_DELTA = 1000 / 60;
  /** Максимальный момент мотора при мощности 100 % (в единицах Matter) */
  const MOTOR_TORQUE = 150;
  const LOST_Y = 6000;

  /* Расширения Matter.js (исключения столкновений, верёвки, нагрузка) — в matter-patches.js */
  const anchorA = (c) => M.physLabAnchor(c, 'A');
  const anchorB = (c) => M.physLabAnchor(c, 'B');

  class Simulation {
    /**
     * @param {object} sceneJSON  данные сцены (будут скопированы)
     * @param {object} [hooks]    { onBreak(rec), onLost(part) }
     */
    constructor(sceneJSON, hooks) {
      this.scene = new PL.Scene(U.clone(sceneJSON));
      this.hooks = hooks || {};
      this.engine = Engine.create({
        positionIterations: 8,
        velocityIterations: 6,
        constraintIterations: 8,
        enableSleeping: false,
      });
      this.world = this.engine.world;
      this.setGravity(this.scene.world.gravity);
      this.bodies = new Map(); // partId → body
      this.joints = new Map(); // jointId → { joint, cons[], load, peak, broken }
      this.time = 0; // мс симуляции
      this.acc = 0;
      this.speed = 1;
      this.trails = new Map();
      this.trailIds = new Set();
      this.effects = []; // вспышки разрушений и взрывов для отрисовки
      this.grabC = null;
      this.stepCount = 0;

      for (const p of this.scene.parts) this._addBody(p);
      for (const j of this.scene.joints) this._buildJoint(j);

      Events.on(this.engine, 'beforeUpdate', (e) => this._beforeUpdate(e.delta));
    }

    setGravity(g) {
      this.scene.world.gravity = g;
      this.engine.gravity.x = 0;
      this.engine.gravity.y = g / 10; // gravity.scale = 0.001 → 1 соответствует 10 м/с²
    }

    /* ---------- Построение ---------- */

    _createBody(part) {
      const def = C.PARTS[part.type];
      if (!def || def.shape === 'text') return null;
      const opts = {
        label: part.type,
        friction: part.friction,
        restitution: part.restitution,
        frictionAir: part.frictionAir,
        isSensor: !!def.sensor || !!part.ghost, // «фон» — без столкновений
        plugin: { partId: part.id },
      };
      let body;
      if (def.shape === 'circle') body = Bodies.circle(part.x, part.y, part.r, opts, Math.round(U.clamp(part.r * 2, 36, 72)));
      else if (def.shape === 'tri') {
        const verts = Vertices.clockwiseSort(C.triVerts(part).map((p) => ({ x: p.x, y: p.y })));
        body = Body.create(Object.assign({ position: { x: part.x, y: part.y }, vertices: verts }, opts));
      } else body = Bodies.rectangle(part.x, part.y, part.w, part.h, opts);

      Body.setAngle(body, part.angle || 0);
      if (part.mass) Body.setMass(body, part.mass);
      // Matter по умолчанию завышает момент инерции в 4 раза: так устойчивее сварные и шарнирные
      // конструкции. Для шаров и колёс берём настоящий момент инерции диска, иначе они катятся
      // вдвое медленнее, чем должны. Ось у них всегда в центре, поэтому устойчивость не страдает.
      if (def.shape === 'circle') Body.setInertia(body, body.inertia / Body._inertiaScale);
      body.plInertiaPerMass = body.inertia / body.mass;
      if (part.fixedRotation) Body.setInertia(body, Infinity);
      if (part.isStatic || def.sensor) {
        Body.setStatic(body, true);
        body.friction = part.friction !== undefined ? part.friction : 1;
        body.restitution = part.restitution || 0;
      } else if (part.vx || part.vy) {
        Body.setVelocity(body, { x: UN.msToVel(part.vx), y: UN.msToVel(part.vy) });
      }
      body.collisionFilter.plId = body.id;
      body.collisionFilter.plEx = new Set();
      return body;
    }

    _addBody(part) {
      const body = this._createBody(part);
      if (!body) return null;
      this.bodies.set(part.id, body);
      Composite.add(this.world, body);
      if (part.trail) this.trailIds.add(part.id);
      return body;
    }

    _buildJoint(j) {
      const A = this.bodies.get(j.a);
      const B = j.b ? this.bodies.get(j.b) : null;
      if (!A || (j.b && !B)) return null;
      const wA = U.toWorld({ x: A.position.x, y: A.position.y, angle: A.angle }, j.la);
      // точка B: на детали B или на фоне
      const wB = B ? U.toWorld({ x: B.position.x, y: B.position.y, angle: B.angle }, j.lb) : { x: j.lb.x, y: j.lb.y };
      const make = (pa, pb, extra) => {
        const c = Constraint.create(Object.assign({
          bodyA: A,
          pointA: { x: pa.x - A.position.x, y: pa.y - A.position.y },
          bodyB: B || undefined,
          pointB: B ? { x: pb.x - B.position.x, y: pb.y - B.position.y } : { x: pb.x, y: pb.y },
          damping: 0,
        }, extra));
        c.plTrack = true;
        c.plImp = { x: 0, y: 0 };
        c.plJoint = j.id;
        return c;
      };
      const cons = [];
      if (j.type === 'hinge') {
        cons.push(make(wA, wA, { length: 0, stiffness: 1 }));
      } else if (j.type === 'weld') {
        // два жёстких штифта по разные стороны от точки — поворот невозможен
        const axis = U.rot({ x: 1, y: 0 }, A.angle);
        for (const s of [-14, 14]) {
          const p = { x: wA.x + axis.x * s, y: wA.y + axis.y * s };
          cons.push(make(p, p, { length: 0, stiffness: 1 }));
        }
      } else if (j.type === 'spring') {
        cons.push(make(wA, wB, { length: j.length, stiffness: j.stiffness, damping: j.damping }));
      } else if (j.type === 'rope') {
        const c = make(wA, wB, { length: j.length, stiffness: 1 });
        c.plRope = true;
        cons.push(c);
      }
      Composite.add(this.world, cons);
      const rec = { joint: j, cons, load: 0, peak: 0, broken: false };
      this.joints.set(j.id, rec);
      this._refreshExclusions([j.a, j.b]);
      return rec;
    }

    /** Пересчитать, с кем не сталкиваются тела (по живым соединениям) */
    _refreshExclusions(partIds) {
      for (const id of partIds) {
        const body = id && this.bodies.get(id);
        if (!body) continue;
        body.collisionFilter.plEx.clear();
        for (const rec of this.joints.values()) {
          const j = rec.joint;
          if (rec.broken || j.collide || !j.b) continue;
          const other = j.a === id ? j.b : j.b === id ? j.a : null;
          const ob = other && this.bodies.get(other);
          if (ob) body.collisionFilter.plEx.add(ob.id);
        }
      }
    }

    /* ---------- Шаг симуляции ---------- */

    _beforeUpdate(delta) {
      const ts = delta / BASE_DELTA;
      for (const rec of this.joints.values()) {
        for (const c of rec.cons) {
          c.plImp.x = 0;
          c.plImp.y = 0;
        }
        const j = rec.joint;
        if (rec.broken || j.type !== 'hinge' || !j.motor || !j.motor.enabled) continue;
        let driven = this.bodies.get(j.a);
        let base = j.b ? this.bodies.get(j.b) : null;
        let sign = 1;
        if (!driven) continue;
        if (driven.isStatic) {
          if (!base || base.isStatic) continue;
          [driven, base] = [base, driven];
          sign = -1;
        }
        const invA = driven.inverseInertia;
        const invB = base && !base.isStatic ? base.inverseInertia : 0;
        if (invA + invB === 0) continue;
        const target = UN.rpmToAngVel(j.motor.rpm) * sign;
        const wA = Body.getAngularVelocity(driven);
        const wB = base && !base.isStatic ? Body.getAngularVelocity(base) : 0;
        const maxImp = (j.motor.power / 100) * MOTOR_TORQUE * ts;
        const imp = U.clamp((target - (wA - wB)) / (invA + invB), -maxImp, maxImp);
        Body.setAngularVelocity(driven, wA + imp * invA);
        if (invB) Body.setAngularVelocity(base, wB - imp * invB);
      }
    }

    _afterStep(h) {
      // нагрузка на соединения: импульс, переданный за шаг → сила в ньютонах
      for (const rec of this.joints.values()) {
        if (rec.broken) continue;
        let f = 0;
        for (const c of rec.cons) {
          const invA = c.bodyA && !c.bodyA.isStatic ? c.bodyA.inverseMass : 0;
          const invB = c.bodyB && !c.bodyB.isStatic ? c.bodyB.inverseMass : 0;
          if (invA + invB === 0) continue;
          const imp = Math.hypot(c.plImp.x, c.plImp.y);
          // часть импульса Matter передаёт «тёплым стартом» (Constraint._warming), учитываем её
          f += UN.forceToN(imp / (invA + invB) / (h * h)) / (1 - Constraint._warming);
        }
        rec.load += (f - rec.load) * 0.12;
        if (this.time > 300) rec.peak = Math.max(rec.peak, rec.load);
        const s = rec.joint.strength;
        if (s > 0 && this.time > 150 && rec.load > s) this.breakJoint(rec.joint.id);
      }
      // улетевшие за пределы мира тела убираем
      for (const [id, body] of this.bodies) {
        if (body.position.y > LOST_Y || Math.abs(body.position.x) > 40000 || body.position.y < -40000) {
          const part = this.scene.part(id);
          this.removePart(id);
          if (part && this.hooks.onLost) this.hooks.onLost(part);
        }
      }
      // траектории
      if (this.stepCount % 3 === 0) {
        for (const id of this.trailIds) {
          const b = this.bodies.get(id);
          if (!b) continue;
          let t = this.trails.get(id);
          if (!t) this.trails.set(id, (t = []));
          t.push({ x: b.position.x, y: b.position.y });
          if (t.length > 600) t.shift();
        }
      }
      this.effects = this.effects.filter((e) => this.time - e.t < 700);
    }

    step(h) {
      Engine.update(this.engine, h);
      this.time += h;
      this.stepCount += 1;
      this._afterStep(h);
    }

    /** Продвинуть мир на реальное время realMs с учётом замедления/ускорения */
    advance(realMs) {
      this.acc += Math.min(realMs, 50) * this.speed;
      const h = this.speed < 0.5 ? 1000 / 240 : 1000 / 120;
      let n = 0;
      while (this.acc >= h && n < 16) {
        this.step(h);
        this.acc -= h;
        n += 1;
      }
      if (n >= 16) this.acc = 0;
      return n;
    }

    /** Один кадр (для кнопки «Шаг») */
    stepFrame() {
      for (let i = 0; i < 2; i++) this.step(1000 / 120);
    }

    /* ---------- Запросы ---------- */

    body(partId) {
      return this.bodies.get(partId) || null;
    }

    getPose(part) {
      const b = this.bodies.get(part.id);
      if (b) return { x: b.position.x, y: b.position.y, angle: b.angle };
      return part.lost ? null : { x: part.x, y: part.y, angle: part.angle || 0 };
    }

    /** Скорость детали в м/с */
    velocity(partId) {
      const b = this.bodies.get(partId);
      if (!b || b.isStatic) return { x: 0, y: 0, speed: 0, rpm: 0 };
      const v = Body.getVelocity(b);
      const x = UN.velToMs(v.x);
      const y = UN.velToMs(v.y);
      return { x, y, speed: Math.hypot(x, y), rpm: UN.angVelToRpm(Body.getAngularVelocity(b)) };
    }

    /** Мировые точки крепления соединения: [{a, b}] для каждого ограничения */
    jointAnchors(jointId) {
      const rec = this.joints.get(jointId);
      if (!rec || rec.broken) return null;
      return rec.cons.map((c) => ({ a: anchorA(c), b: anchorB(c) }));
    }

    jointRecord(jointId) {
      return this.joints.get(jointId) || null;
    }

    /** Касаются ли друг друга две детали прямо сейчас */
    touching(partIdA, partIdB) {
      const a = this.bodies.get(partIdA);
      const b = this.bodies.get(partIdB);
      if (!a || !b) return false;
      return Query.collides(a, [b]).length > 0;
    }

    /** Список id деталей, касающихся данной */
    touchingAny(partId) {
      const a = this.bodies.get(partId);
      if (!a) return [];
      const others = [];
      for (const [id, b] of this.bodies) if (b !== a) others.push(b);
      return Query.collides(a, others).map((col) => {
        const other = col.bodyA === a || col.bodyA.parent === a ? col.bodyB : col.bodyA;
        return (other.parent || other).plugin.partId;
      });
    }

    /* ---------- Живое взаимодействие ---------- */

    grab(partId, worldPt) {
      this.release();
      const b = this.bodies.get(partId);
      if (!b || b.isStatic) return false;
      this.grabC = Constraint.create({
        pointA: { x: worldPt.x, y: worldPt.y },
        bodyB: b,
        pointB: { x: worldPt.x - b.position.x, y: worldPt.y - b.position.y },
        length: 0.01,
        stiffness: 0.12,
        damping: 0.06,
      });
      this.grabC.plGrab = partId;
      Composite.add(this.world, this.grabC);
      return true;
    }

    moveGrab(worldPt) {
      if (this.grabC) {
        this.grabC.pointA.x = worldPt.x;
        this.grabC.pointA.y = worldPt.y;
      }
    }

    release() {
      if (this.grabC) {
        Composite.remove(this.world, this.grabC);
        this.grabC = null;
      }
    }

    /** Импульс J (Н·с, вектор) в мировой точке детали */
    applyImpulse(partId, worldPt, J) {
      const b = this.bodies.get(partId);
      if (!b || b.isStatic) return false;
      const v = Body.getVelocity(b);
      Body.setVelocity(b, { x: v.x + UN.msToVel(J.x / b.mass), y: v.y + UN.msToVel(J.y / b.mass) });
      if (b.inverseInertia > 0 && worldPt) {
        const r = { x: (worldPt.x - b.position.x) / 100, y: (worldPt.y - b.position.y) / 100 };
        const dw = (r.x * J.y - r.y * J.x) / (b.inertia / 10000); // рад/с
        Body.setAngularVelocity(b, Body.getAngularVelocity(b) + dw / 60);
      }
      return true;
    }

    explode(pt, radius, dvMax) {
      for (const b of this.bodies.values()) {
        if (b.isStatic) continue;
        const d = Vector.sub(b.position, pt);
        const dist = Vector.magnitude(d);
        if (dist > radius) continue;
        const dir = dist > 1 ? Vector.div(d, dist) : { x: 0, y: -1 };
        const k = (1 - dist / radius) * dvMax;
        const v = Body.getVelocity(b);
        Body.setVelocity(b, { x: v.x + UN.msToVel(dir.x * k), y: v.y + UN.msToVel(dir.y * k - k * 0.25) });
        if (b.inverseInertia > 0) Body.setAngularVelocity(b, Body.getAngularVelocity(b) + (Math.random() - 0.5) * 0.2 * (k / dvMax));
      }
      this.effects.push({ type: 'boom', x: pt.x, y: pt.y, r: radius, t: this.time });
    }

    /* ---------- Изменения во время симуляции ---------- */

    addPart(partData) {
      const part = U.clone(partData);
      this.scene.addPart(part);
      this._addBody(part);
      return part;
    }

    removePart(partId) {
      const b = this.bodies.get(partId);
      if (b) {
        if (this.grabC && this.grabC.bodyB === b) this.release();
        Composite.remove(this.world, b);
        this.bodies.delete(partId);
      }
      for (const [id, rec] of this.joints) {
        if (rec.joint.a === partId || rec.joint.b === partId) {
          Composite.remove(this.world, rec.cons);
          this.joints.delete(id);
        }
      }
      const part = this.scene.part(partId);
      if (part) part.lost = true;
      this.scene.removePart(partId);
      this.trailIds.delete(partId);
      this.trails.delete(partId);
    }

    addJoint(jointData) {
      const j = U.clone(jointData);
      this.scene.addJoint(j);
      return this._buildJoint(j);
    }

    removeJoint(jointId) {
      const rec = this.joints.get(jointId);
      if (rec) {
        Composite.remove(this.world, rec.cons);
        this.joints.delete(jointId);
        this._refreshExclusions([rec.joint.a, rec.joint.b]);
      }
      this.scene.removeJoint(jointId);
    }

    breakJoint(jointId) {
      const rec = this.joints.get(jointId);
      if (!rec || rec.broken) return;
      const anchors = this.jointAnchors(jointId);
      rec.broken = true;
      Composite.remove(this.world, rec.cons);
      this._refreshExclusions([rec.joint.a, rec.joint.b]);
      if (anchors && anchors[0]) this.effects.push({ type: 'snap', x: anchors[0].a.x, y: anchors[0].a.y, t: this.time });
      if (this.hooks.onBreak) this.hooks.onBreak(rec);
    }

    /** Применить изменённые свойства детали к живому телу */
    updatePart(partData) {
      const part = this.scene.part(partData.id);
      const body = this.bodies.get(partData.id);
      if (!part) return;
      const geometryChanged = ['w', 'h', 'r', 'flip'].some((k) => partData[k] !== undefined && partData[k] !== part[k]);
      Object.assign(part, U.clone(partData), { x: part.x, y: part.y, angle: part.angle });
      if (!body) return;
      if (geometryChanged) return this._rebuildBody(part);
      if (part.trail) this.trailIds.add(part.id);
      else {
        this.trailIds.delete(part.id);
        this.trails.delete(part.id);
      }
      const shouldStatic = !!part.isStatic || !!C.PARTS[part.type].sensor;
      if (shouldStatic !== body.isStatic) {
        Body.setStatic(body, shouldStatic);
        if (!shouldStatic) {
          Body.setMass(body, part.mass);
          Body.setInertia(body, part.fixedRotation ? Infinity : body.plInertiaPerMass * part.mass);
        }
      }
      body.friction = part.friction;
      body.restitution = part.restitution;
      body.frictionAir = part.frictionAir;
      body.isSensor = !!C.PARTS[part.type].sensor || !!part.ghost;
      if (!body.isStatic) {
        if (Math.abs(body.mass - part.mass) > 1e-9) Body.setMass(body, part.mass);
        Body.setInertia(body, part.fixedRotation ? Infinity : body.plInertiaPerMass * part.mass);
      }
    }

    _rebuildBody(part) {
      const old = this.bodies.get(part.id);
      const pose = { x: old.position.x, y: old.position.y, angle: old.angle };
      const vel = Body.getVelocity(old);
      const av = Body.getAngularVelocity(old);
      const attached = this.scene.jointsOf(part.id);
      // локальные точки соединений на этой детали остаются прежними
      for (const j of attached) {
        const rec = this.joints.get(j.id);
        if (rec) {
          Composite.remove(this.world, rec.cons);
          this.joints.delete(j.id);
        }
      }
      if (this.grabC && this.grabC.bodyB === old) this.release();
      Composite.remove(this.world, old);
      const tmp = Object.assign({}, part, pose, { vx: 0, vy: 0 });
      const body = this._createBody(tmp);
      this.bodies.set(part.id, body);
      Composite.add(this.world, body);
      if (!body.isStatic) {
        Body.setVelocity(body, vel);
        Body.setAngularVelocity(body, av);
      }
      for (const j of attached) this._buildJoint(j);
    }

    /** Применить изменённые свойства соединения */
    updateJoint(jointData) {
      const j = this.scene.joint(jointData.id);
      const rec = this.joints.get(jointData.id);
      if (!j) return;
      Object.assign(j, U.clone(jointData), { la: j.la, lb: j.lb, a: j.a, b: j.b });
      if (!rec || rec.broken) return;
      rec.joint = j;
      for (const c of rec.cons) {
        if (j.type === 'spring') {
          c.stiffness = j.stiffness;
          c.damping = j.damping;
          c.length = j.length;
        }
        if (j.type === 'rope') c.length = j.length;
      }
      this._refreshExclusions([j.a, j.b]);
    }

    /** «Зафиксировать»: текущее состояние мира как новая конструкция */
    bake() {
      const data = this.scene.toJSON();
      data.parts = data.parts.filter((p) => !p.lost).map((p) => {
        const b = this.bodies.get(p.id);
        if (b) {
          p.x = U.round(b.position.x, 2);
          p.y = U.round(b.position.y, 2);
          p.angle = U.round(b.angle, 5);
        }
        p.vx = 0;
        p.vy = 0;
        delete p.lost;
        return p;
      });
      data.joints = data.joints.filter((j) => {
        const rec = this.joints.get(j.id);
        return rec && !rec.broken;
      });
      return data;
    }

    destroy() {
      this.release();
      Events.off(this.engine);
      Composite.clear(this.world, false, true);
      Engine.clear(this.engine);
      this.bodies.clear();
      this.joints.clear();
    }
  }

  Simulation.MOTOR_TORQUE = MOTOR_TORQUE;
  PL.Simulation = Simulation;
})();
