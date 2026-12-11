/*
 * editor.js — управление мышью и клавиатурой на холсте.
 *
 * Инструменты:
 *  select  — выбор и перемещение (в симуляции — «рука»: тянуть тела мышью);
 *  part    — поставить деталь (app.tool.type);
 *  joint   — соединение: hinge/motor/weld (один клик), spring/rope (два клика);
 *  impulse — толчок (в симуляции) или начальная скорость (в конструкторе);
 *  explode — взрыв (только в симуляции).
 * Правая или средняя кнопка — панорама, колесо — масштаб.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;

  const RIGID = ['hinge', 'weld'];

  /** Попадание точки p в деталь с позой pose */
  function hitPart(part, pose, p, tol) {
    const def = C.PARTS[part.type];
    if (!def || !pose) return false;
    if (def.shape === 'circle') return U.dist(p, pose) <= part.r + tol;
    if (def.shape === 'text') {
      const b = C.bounds(part, pose);
      return p.x >= b.minX - tol && p.x <= b.maxX + tol && p.y >= b.minY - tol && p.y <= b.maxY + tol;
    }
    const lp = U.toLocal(pose, p);
    if (def.shape === 'tri') {
      const poly = C.triVerts(part);
      if (U.pointInPoly(lp, poly)) return true;
      for (let i = 0; i < 3; i++) if (U.segDist(lp, poly[i], poly[(i + 1) % 3]) <= tol) return true;
      return false;
    }
    return Math.abs(lp.x) <= part.w / 2 + tol && Math.abs(lp.y) <= part.h / 2 + tol;
  }

  /**
   * Пересчёт точек крепления после перемещения/поворота деталей moving.
   * Жёсткие соединения «едут» вместе с передвинутой деталью и заново
   * крепятся к неподвижной; у пружин и верёвок с автодлиной обновляется длина.
   */
  function reanchor(scene, moving) {
    const pose = (id) => scene.part(id);
    for (const j of scene.joints) {
      const aM = moving.has(j.a);
      const bM = j.b ? moving.has(j.b) : false;
      const A = pose(j.a);
      if (!A) continue;
      if (RIGID.includes(j.type)) {
        if (!j.b) {
          if (aM) j.lb = U.toWorld(A, j.la);
        } else if (aM && !bM) {
          j.lb = U.toLocal(pose(j.b), U.toWorld(A, j.la));
        } else if (bM && !aM) {
          j.la = U.toLocal(A, U.toWorld(pose(j.b), j.lb));
        }
      } else if (j.autoLength && (aM || bM)) {
        const wa = U.toWorld(A, j.la);
        const wb = j.b ? U.toWorld(pose(j.b), j.lb) : j.lb;
        j.length = U.round(Math.max(1, U.dist(wa, wb)), 2);
      }
    }
  }

  class Editor {
    constructor(app, canvas) {
      this.app = app;
      this.canvas = canvas;
      this.drag = null; // текущая операция мышью
      this.pending = null; // первый клик пружины/верёвки
      this.hover = null;
      this.mouse = { x: 0, y: 0 };
      this.mouseWorld = { x: 0, y: 0 };
      this.spaceDown = false;
      this.bind();
    }

    get cam() {
      return this.app.camera;
    }

    bind() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (e) => this.onDown(e));
      c.addEventListener('pointermove', (e) => this.onMove(e));
      c.addEventListener('pointerup', (e) => this.onUp(e));
      c.addEventListener('pointercancel', (e) => this.onUp(e));
      c.addEventListener('pointerleave', () => {
        this.hover = null;
        this.mouseInside = false;
      });
      c.addEventListener('pointerenter', () => (this.mouseInside = true));
      c.addEventListener('dblclick', (e) => this.onDouble(e));
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const s = this.screenPt(e);
        const k = e.ctrlKey ? 0.01 : 0.0016;
        this.cam.zoomAt(s, Math.exp(-e.deltaY * k));
        this.app.ui.updateZoom();
      }, { passive: false });
      window.addEventListener('keydown', (e) => this.onKey(e));
      window.addEventListener('keyup', (e) => {
        if (e.code === 'Space') this.spaceDown = false;
      });
    }

    screenPt(e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    snap(v) {
      return this.app.settings.snap ? Math.round(v / 10) * 10 : v;
    }

    /* ---------- поиск под курсором ---------- */

    /** Детали под точкой, верхняя первой. Надписи и цели — по желанию. */
    partsAt(p, opts = {}) {
      const tol = (opts.tol !== undefined ? opts.tol : 3) / this.cam.zoom;
      const scene = this.app.viewScene();
      const res = [];
      const parts = scene.parts;
      const order = [];
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].type === 'label') order.push(parts[i]);
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].type !== 'label' && parts[i].type !== 'goal') order.push(parts[i]);
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].type === 'goal') order.push(parts[i]);
      for (const part of order) {
        if (opts.bodiesOnly && !C.isBody(part)) continue;
        const pose = this.app.poseOf(part);
        if (pose && hitPart(part, pose, p, tol)) res.push(part);
      }
      return res;
    }

    jointAt(p) {
      const scene = this.app.viewScene();
      const tol = 9 / this.cam.zoom;
      for (let i = scene.joints.length - 1; i >= 0; i--) {
        const j = scene.joints[i];
        const pts = this.app.jointWorld(j);
        if (!pts) continue;
        if (j.type === 'spring' || j.type === 'rope') {
          if (U.segDist(p, pts.a, pts.b) <= tol * 0.8) return j;
        } else if (U.dist(p, pts.a) <= tol) return j;
      }
      return null;
    }

    /** Точка крепления: у колёс и шаров «прилипает» к центру */
    anchorPoint(part, p) {
      if (!part) return { x: this.snapFine(p.x), y: this.snapFine(p.y) };
      const pose = this.app.poseOf(part);
      if (C.isCircle(part) && U.dist(p, pose) < part.r * 0.5) return { x: pose.x, y: pose.y };
      return p;
    }

    snapFine(v) {
      return this.app.settings.snap ? Math.round(v / 5) * 5 : v;
    }

    rotateHandleHit(p) {
      const app = this.app;
      if (app.mode !== 'edit' || app.selection.parts.size !== 1) return null;
      const part = app.scene.part([...app.selection.parts][0]);
      if (!part || part.locked) return null;
      const hp = PL.Renderer.rotateHandlePos(part, part, this.cam.zoom);
      return U.dist(p, hp) <= 10 / this.cam.zoom ? part : null;
    }

    /* ---------- мышь ---------- */

    onDown(e) {
      const app = this.app;
      this.canvas.setPointerCapture(e.pointerId);
      const s = this.screenPt(e);
      const w = this.cam.toWorld(s);
      this.mouse = s;
      this.mouseWorld = w;
      const tool = app.tool;

      if (e.button === 1 || e.button === 2 || this.spaceDown) {
        this.drag = { type: 'pan', last: s, start: s, button: e.button };
        return;
      }
      if (e.button !== 0) return;

      if (tool.kind === 'part') return this.placePart(w, e);
      if (tool.kind === 'joint') return this.jointClick(w);
      if (tool.kind === 'explode') {
        if (app.mode === 'sim') {
          app.sim.explode(w, 230, 9);
          app.noteInterference();
        } else app.toast('Взрыв работает во время симуляции: нажмите «Пуск»', 'info');
        return;
      }
      if (tool.kind === 'impulse') return this.startImpulse(w);

      // выбор / рука
      const joint = this.jointAt(w);
      const parts = this.partsAt(w);
      const part = parts[0] || null;

      if (app.mode === 'sim') {
        if (joint && !part) {
          app.select([], [joint.id], e.shiftKey);
          return;
        }
        if (part) {
          app.select([part.id], [], e.shiftKey);
          const body = app.sim.body(part.id);
          if (body && !body.isStatic) {
            app.sim.grab(part.id, w);
            app.noteInterference();
            this.drag = { type: 'grab', partId: part.id };
            this.canvas.style.cursor = 'grabbing';
            return;
          }
        }
        this.drag = { type: 'pan', last: s, start: s, clickClear: !part };
        return;
      }

      // конструктор
      const rotPart = this.rotateHandleHit(w);
      if (rotPart) {
        this.drag = {
          type: 'rotate',
          part: rotPart,
          snapshot: app.snapshot(),
          start: rotPart.angle,
          a0: Math.atan2(w.y - rotPart.y, w.x - rotPart.x),
        };
        return;
      }
      if (joint && (!part || U.dist(w, app.jointWorld(joint).a) < 9 / this.cam.zoom)) {
        app.select([], [joint.id], e.shiftKey);
        return;
      }
      if (part) {
        if (e.shiftKey) {
          app.select([part.id], [], true);
          return;
        }
        if (!app.selection.parts.has(part.id)) app.select([part.id], []);
        const ids = [...app.selection.parts].filter((id) => {
          const p = app.scene.part(id);
          return p && !p.locked;
        });
        if (!ids.length) return;
        const origin = new Map(ids.map((id) => [id, { x: app.scene.part(id).x, y: app.scene.part(id).y }]));
        this.drag = { type: 'move', start: w, ids, origin, primary: part.locked ? ids[0] : part.id, snapshot: app.snapshot(), moved: false };
        return;
      }
      this.drag = { type: 'box', start: w, end: w, additive: e.shiftKey };
      if (!e.shiftKey) app.select([], []);
    }

    onMove(e) {
      const app = this.app;
      const s = this.screenPt(e);
      const w = this.cam.toWorld(s);
      this.mouse = s;
      this.mouseWorld = w;
      const d = this.drag;
      if (!d) {
        this.updateHover(w);
        return;
      }
      if (d.type === 'pan') {
        this.cam.panBy(s.x - d.last.x, s.y - d.last.y);
        d.last = s;
        if (U.dist(s, d.start) > 4) d.panned = true;
      } else if (d.type === 'grab') {
        app.sim.moveGrab(w);
      } else if (d.type === 'move') {
        const o = d.origin.get(d.primary);
        let dx = w.x - d.start.x;
        let dy = w.y - d.start.y;
        if (app.settings.snap) {
          dx = this.snap(o.x + dx) - o.x;
          dy = this.snap(o.y + dy) - o.y;
        }
        if (!d.moved && Math.hypot(w.x - d.start.x, w.y - d.start.y) * this.cam.zoom < 3) return;
        d.moved = true;
        for (const id of d.ids) {
          const p = app.scene.part(id);
          const or = d.origin.get(id);
          p.x = U.round(or.x + dx, 2);
          p.y = U.round(or.y + dy, 2);
        }
        reanchor(app.scene, new Set(d.ids));
        app.ui.refreshLive();
      } else if (d.type === 'rotate') {
        let ang = d.start + Math.atan2(w.y - d.part.y, w.x - d.part.x) - d.a0;
        const step = e.shiftKey ? U.rad(15) : app.settings.snap ? U.rad(5) : 0;
        if (step) ang = Math.round(ang / step) * step;
        d.part.angle = U.round(U.normAngle(ang), 5);
        reanchor(app.scene, new Set([d.part.id]));
        app.ui.refreshLive();
      } else if (d.type === 'box') {
        d.end = w;
      } else if (d.type === 'impulse' || d.type === 'velocity') {
        d.end = w;
      }
    }

    onUp(e) {
      const app = this.app;
      const d = this.drag;
      this.drag = null;
      if (!d) return;
      if (d.type === 'pan') {
        if (!d.panned && d.button === 2 && app.tool.kind !== 'select') app.setTool({ kind: 'select' });
        else if (!d.panned && d.clickClear) app.select([], []);
      } else if (d.type === 'grab') {
        app.sim.release();
        this.canvas.style.cursor = '';
      } else if (d.type === 'move') {
        if (d.moved) app.commit(d.snapshot);
      } else if (d.type === 'rotate') {
        app.commit(d.snapshot);
      } else if (d.type === 'box') {
        const b = {
          minX: Math.min(d.start.x, d.end.x),
          maxX: Math.max(d.start.x, d.end.x),
          minY: Math.min(d.start.y, d.end.y),
          maxY: Math.max(d.start.y, d.end.y),
        };
        if ((b.maxX - b.minX) * this.cam.zoom < 4 && (b.maxY - b.minY) * this.cam.zoom < 4) return;
        const inside = (p) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
        const parts = app.scene.parts.filter((p) => !p.locked && inside(p)).map((p) => p.id);
        const set = new Set(parts);
        const joints = app.scene.joints.filter((j) => !j.locked && set.has(j.a) && (!j.b || set.has(j.b))).map((j) => j.id);
        app.select(parts, joints, d.additive);
      } else if (d.type === 'impulse') {
        this.finishImpulse(d);
      } else if (d.type === 'velocity') {
        this.finishVelocity(d);
      }
    }

    onDouble(e) {
      const app = this.app;
      const w = this.cam.toWorld(this.screenPt(e));
      const part = this.partsAt(w, { bodiesOnly: true })[0];
      if (!part || app.tool.kind !== 'select') return;
      const group = app.viewScene().connectedGroup(part.id);
      const joints = app.viewScene().joints.filter((j) => group.has(j.a) && (!j.b || group.has(j.b))).map((j) => j.id);
      app.select([...group], joints);
      app.toast('Выбран механизм целиком: ' + group.size + ' дет.', 'info');
    }

    updateHover(w) {
      const app = this.app;
      const tool = app.tool;
      if (tool.kind === 'part') {
        this.hover = null;
        return;
      }
      const joint = tool.kind === 'select' ? this.jointAt(w) : null;
      const part = this.partsAt(w, { bodiesOnly: tool.kind !== 'select' })[0] || null;
      this.hover = { partId: part && !joint ? part.id : null, jointId: joint ? joint.id : null };
      let cursor = '';
      if (tool.kind === 'select') {
        if (app.mode === 'sim') cursor = part && app.sim.body(part.id) && !app.sim.body(part.id).isStatic ? 'grab' : '';
        else if (this.rotateHandleHit(w)) cursor = 'alias';
        else if (part && !part.locked) cursor = 'move';
        else if (joint || part) cursor = 'pointer';
      } else cursor = 'crosshair';
      this.canvas.style.cursor = cursor;
    }

    /* ---------- инструменты ---------- */

    placePart(w, e) {
      const app = this.app;
      const pos = { x: this.snap(w.x), y: this.snap(w.y) };
      const part = app.addPart(app.tool.type, pos.x, pos.y);
      if (part && !(e && e.shiftKey)) app.setTool({ kind: 'select' });
    }

    jointClick(w) {
      const app = this.app;
      const type = app.tool.type;
      const def = C.JOINTS[type];
      const cands = this.partsAt(w, { bodiesOnly: true, tol: 2 });
      if (def.clicks === 1) {
        if (!cands.length) return app.toast('Кликните по детали: по месту, где перекрываются две детали, или по одной — чтобы прикрепить её к фону', 'warn');
        const A = cands[0];
        const B = cands[1] || null;
        const pt = this.anchorPoint(A, w);
        if (type === 'motor') {
          const existing = this.findHingeNear(pt, A, B);
          if (existing) return app.enableMotor(existing.id);
        }
        const j = C.makeJoint(type);
        j.a = A.id;
        j.b = B ? B.id : null;
        j.la = U.toLocal(app.poseOf(A), pt);
        j.lb = B ? U.toLocal(app.poseOf(B), pt) : { x: pt.x, y: pt.y };
        app.addJoint(j);
        return;
      }
      // пружина / верёвка: два клика
      const part = cands[0] || null;
      const pt = this.anchorPoint(part, w);
      if (!this.pending) {
        this.pending = { part, point: pt };
        app.setHint(part ? 'Теперь кликните по второй детали или по фону' : 'Точка на фоне выбрана. Теперь кликните по детали');
        return;
      }
      const first = this.pending;
      this.pending = null;
      app.setHint(null);
      let A = first.part;
      let pa = first.point;
      let B = part;
      let pb = pt;
      if (!A && !B) return app.toast('Хотя бы один конец должен быть на детали', 'warn');
      if (A && B && A.id === B.id) return app.toast('Концы должны быть на разных деталях', 'warn');
      if (!A) {
        [A, B] = [B, A];
        [pa, pb] = [pb, pa];
      }
      const j = C.makeJoint(type);
      j.a = A.id;
      j.b = B ? B.id : null;
      j.la = U.toLocal(app.poseOf(A), pa);
      j.lb = B ? U.toLocal(app.poseOf(B), pb) : { x: pb.x, y: pb.y };
      j.length = U.round(Math.max(5, U.dist(pa, pb)), 2);
      j.autoLength = true;
      app.addJoint(j);
    }

    findHingeNear(pt, A, B) {
      const app = this.app;
      return app.viewScene().joints.find((j) => {
        if (j.type !== 'hinge') return false;
        const same = (j.a === A.id && j.b === (B ? B.id : null)) || (B && j.a === B.id && j.b === A.id);
        if (!same) return false;
        const pts = app.jointWorld(j);
        return pts && U.dist(pts.a, pt) < 14;
      });
    }

    startImpulse(w) {
      const app = this.app;
      const part = this.partsAt(w, { bodiesOnly: true })[0];
      if (!part) return;
      if (app.mode === 'sim') {
        const body = app.sim.body(part.id);
        if (!body || body.isStatic) return app.toast('Неподвижную деталь толкнуть нельзя', 'warn');
        app.select([part.id], []);
        const pose = app.poseOf(part);
        this.drag = { type: 'impulse', partId: part.id, local: U.toLocal(pose, w), end: w };
      } else {
        if (part.locked || part.isStatic) return app.toast('Начальную скорость можно задать только подвижной детали', 'warn');
        app.select([part.id], []);
        this.drag = { type: 'velocity', partId: part.id, end: w };
      }
    }

    impulseVector(d) {
      const part = this.app.viewScene().part(d.partId);
      const pose = part && this.app.poseOf(part);
      if (!pose) return null;
      const from = U.toWorld(pose, d.local);
      const k = this.app.settings.impulseScale; // Н·с на пиксель экрана
      const v = U.scale(U.sub(d.end, from), this.cam.zoom * k);
      return { from, J: v, mag: U.len(v) };
    }

    finishImpulse(d) {
      const iv = this.impulseVector(d);
      if (!iv || iv.mag < 0.05) return;
      this.app.sim.applyImpulse(d.partId, iv.from, iv.J);
      this.app.noteInterference();
    }

    velocityVector(d) {
      const part = this.app.scene.part(d.partId);
      if (!part) return null;
      const v = U.scale(U.sub(d.end, part), 1 / 18);
      return { from: part, v };
    }

    finishVelocity(d) {
      const vv = this.velocityVector(d);
      if (!vv) return;
      const len = U.len(vv.v);
      this.app.editPart(d.partId, len < 0.2 ? { vx: 0, vy: 0 } : { vx: U.round(vv.v.x, 1), vy: U.round(vv.v.y, 1) }, 'commit');
    }

    /** Подсказки поверх холста для рендерера */
    overlay() {
      const app = this.app;
      const o = {};
      const d = this.drag;
      const w = this.mouseWorld;
      if (app.tool.kind === 'part' && !d && this.mouseInside) {
        const ghost = C.makePart(app.tool.type, this.snap(w.x), this.snap(w.y));
        o.ghost = ghost;
      }
      if (app.tool.kind === 'joint' && this.mouseInside) {
        const part = this.partsAt(w, { bodiesOnly: true, tol: 2 })[0] || null;
        o.cursorMark = this.anchorPoint(part, w);
        if (this.pending) o.jointPreview = { from: this.pending.point, to: o.cursorMark };
      }
      if (app.tool.kind === 'explode' && this.mouseInside) o.explodeRadius = { x: w.x, y: w.y, r: 230 };
      if (d && d.type === 'box') {
        o.box = { minX: Math.min(d.start.x, d.end.x), maxX: Math.max(d.start.x, d.end.x), minY: Math.min(d.start.y, d.end.y), maxY: Math.max(d.start.y, d.end.y) };
      }
      if (d && d.type === 'impulse') {
        const iv = this.impulseVector(d);
        if (iv) o.impulse = { from: iv.from, to: d.end, label: U.fmt(iv.mag, 1) + ' Н·с' };
      }
      if (d && d.type === 'velocity') {
        const vv = this.velocityVector(d);
        if (vv) o.impulse = { from: vv.from, to: d.end, label: 'v₀ = ' + U.fmt(U.len(vv.v), 1) + ' м/с' };
      }
      if (d && (d.type === 'move' || d.type === 'rotate')) o.hideHandle = d.type === 'move';
      // скорость выбранного тела прямо на холсте
      if (app.mode === 'sim' && app.selection.parts.size === 1) {
        const id = [...app.selection.parts][0];
        const part = app.sim.scene.part(id);
        const body = app.sim.body(id);
        if (part && body && !body.isStatic) {
          const v = app.sim.velocity(id);
          const b = C.bounds(part, app.poseOf(part));
          o.tags = [{ p: { x: (b.minX + b.maxX) / 2, y: b.minY - 16 / this.cam.zoom }, text: U.fmt(v.speed, 2) + ' м/с', color: '#7ef0c8' }];
        }
      }
      return o;
    }

    /* ---------- клавиатура ---------- */

    onKey(e) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('.modal-backdrop')) {
        if (e.key === 'Escape') this.app.ui.closeModal();
        return;
      }
      const app = this.app;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) app.togglePlay();
        return;
      }
      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) app.redo();
        else app.undo();
        return;
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault();
        app.redo();
        return;
      }
      if (mod && e.code === 'KeyC') return app.copy();
      if (mod && e.code === 'KeyV') return app.paste(this.mouseWorld);
      if (mod && e.code === 'KeyD') {
        e.preventDefault();
        return app.duplicate();
      }
      if (mod && e.code === 'KeyA') {
        e.preventDefault();
        return app.selectAll();
      }
      if (mod && e.code === 'KeyS') {
        e.preventDefault();
        return app.ui.openSaves(true);
      }
      if (mod) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        return app.deleteSelection();
      }
      if (e.key === 'Escape') {
        if (this.pending) {
          this.pending = null;
          app.setHint(null);
        } else if (app.tool.kind !== 'select') app.setTool({ kind: 'select' });
        else app.select([], []);
        return;
      }
      if (e.code === 'KeyR') return app.reset();
      if (e.code === 'KeyF') return app.fitView();
      if (e.code === 'KeyG') return app.setSetting('snap', !app.settings.snap);
      if (e.code === 'KeyV') return app.setTool({ kind: 'select' });
      if (e.code === 'KeyQ' || e.code === 'KeyE') return app.rotateSelection(e.code === 'KeyQ' ? -15 : 15);
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && app.mode === 'edit' && app.selection.parts.size) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        app.nudgeSelection(arrows[e.key][0] * step, arrows[e.key][1] * step);
      }
      if (k === '?' ) app.ui.openHelp();
    }
  }

  Editor.reanchor = reanchor;
  Editor.hitPart = hitPart;
  PL.Editor = Editor;
})();
