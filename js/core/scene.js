/*
 * scene.js — модель конструкции (то, что редактирует пользователь).
 *
 * Сцена — это обычные данные: список деталей и список соединений.
 * Физический мир Matter.js строится из сцены только при запуске симуляции
 * (см. physics/simulation.js), поэтому режим конструктора и режим симуляции
 * разделены: сброс просто выбрасывает физический мир.
 *
 * Формат JSON (version 1):
 * {
 *   "format": "physics-lab", "version": 1,
 *   "name": "Моя машина", "description": "...",
 *   "world": { "gravity": 9.8 },
 *   "challenge": null | { "id": "bridge", "options": {...} },
 *   "parts":  [ { "id", "type", "x", "y", "angle", "w"/"h" | "r", "mass", ... } ],
 *   "joints": [ { "id", "type", "a", "b", "la": {x,y}, "lb": {x,y}, ... } ]
 * }
 * Координаты в пикселях (100 px = 1 м), углы в радианах.
 * la/lb — точки крепления в локальных координатах детали; если b = null,
 * то lb — точка на фоне в мировых координатах.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;

  const FORMAT = 'physics-lab';
  const VERSION = 1;
  const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

  function sanitizePart(raw, usedIds) {
    if (!raw || typeof raw !== 'object' || !C.PARTS[raw.type]) return null;
    const def = C.PARTS[raw.type];
    const p = C.makePart(raw.type, U.num(raw.x, 0), U.num(raw.y, 0));
    if (typeof raw.id === 'string' && raw.id && !usedIds.has(raw.id)) p.id = raw.id.slice(0, 40);
    usedIds.add(p.id);
    p.angle = U.num(raw.angle, 0);
    if (typeof raw.color === 'string' && COLOR_RE.test(raw.color)) p.color = raw.color;
    if (raw.locked) p.locked = true;
    if (typeof raw.role === 'string') p.role = raw.role.slice(0, 20);
    if (typeof raw.name === 'string') p.name = raw.name.slice(0, 40);
    if (def.shape === 'text') {
      p.text = typeof raw.text === 'string' ? raw.text.slice(0, 300) : def.text;
      p.size = U.clamp(U.num(raw.size, def.size), 8, 120);
      return p;
    }
    if (def.shape === 'circle') p.r = U.clamp(U.num(raw.r, def.r), 3, 1500);
    else {
      p.w = U.clamp(U.num(raw.w, def.w), 4, 6000);
      p.h = U.clamp(U.num(raw.h, def.h), 4, 6000);
    }
    if (def.shape === 'tri') p.flip = !!raw.flip;
    p.isStatic = raw.isStatic !== undefined ? !!raw.isStatic : !!def.isStatic;
    p.restitution = U.clamp(U.num(raw.restitution, p.restitution), 0, 1.2);
    p.friction = U.clamp(U.num(raw.friction, p.friction), 0, 2);
    p.frictionAir = U.clamp(U.num(raw.frictionAir, p.frictionAir), 0, 1);
    p.fixedRotation = !!raw.fixedRotation;
    p.ghost = !!raw.ghost;
    p.vx = U.clamp(U.num(raw.vx, 0), -200, 200);
    p.vy = U.clamp(U.num(raw.vy, 0), -200, 200);
    p.trail = !!raw.trail;
    if (raw.lockSize) p.lockSize = true;
    if (def.density) p.mass = U.clamp(U.num(raw.mass, def.density * C.area(p)), 0.01, 100000);
    return p;
  }

  function sanitizeJoint(raw, partIds, usedIds) {
    if (!raw || typeof raw !== 'object') return null;
    let type = raw.type;
    if (type === 'motor') type = 'hinge';
    if (!['hinge', 'weld', 'spring', 'rope'].includes(type)) return null;
    if (!partIds.has(raw.a)) return null;
    const b = raw.b && partIds.has(raw.b) ? raw.b : null;
    if (b === raw.a) return null;
    const j = C.makeJoint(type);
    if (typeof raw.id === 'string' && raw.id && !usedIds.has(raw.id)) j.id = raw.id.slice(0, 40);
    usedIds.add(j.id);
    j.a = raw.a;
    j.b = b;
    j.la = { x: U.num(raw.la && raw.la.x, 0), y: U.num(raw.la && raw.la.y, 0) };
    j.lb = { x: U.num(raw.lb && raw.lb.x, 0), y: U.num(raw.lb && raw.lb.y, 0) };
    j.strength = U.clamp(U.num(raw.strength, 0), 0, 1e7);
    j.collide = raw.collide !== undefined ? !!raw.collide : j.collide;
    if (raw.locked) j.locked = true;
    if (type === 'hinge') {
      const m = raw.motor || {};
      j.motor = {
        enabled: raw.type === 'motor' || !!m.enabled,
        rpm: U.clamp(U.num(m.rpm, 60), -600, 600),
        power: U.clamp(U.num(m.power, 60), 0, 100),
      };
    }
    if (type === 'spring') {
      j.stiffness = U.clamp(U.num(raw.stiffness, 0.02), 0.0005, 1);
      j.damping = U.clamp(U.num(raw.damping, 0.02), 0, 0.5);
    }
    if (type === 'spring' || type === 'rope') {
      j.length = U.clamp(U.num(raw.length, 100), 1, 20000);
      j.autoLength = raw.autoLength !== undefined ? !!raw.autoLength : false;
    }
    return j;
  }

  class Scene {
    constructor(data) {
      this.load(data || {});
    }

    /** Загрузка с проверкой: всё лишнее и сломанное отбрасывается */
    load(data) {
      if (data.format && data.format !== FORMAT) throw new Error('Это не файл «Физической лаборатории»');
      this.name = typeof data.name === 'string' && data.name.trim() ? data.name.slice(0, 80) : 'Без названия';
      this.description = typeof data.description === 'string' ? data.description.slice(0, 1000) : '';
      const w = data.world || {};
      this.world = { gravity: U.clamp(U.num(w.gravity, 9.8), -50, 50) };
      this.challenge = data.challenge && typeof data.challenge.id === 'string'
        ? { id: data.challenge.id, options: Object.assign({}, data.challenge.options || {}) }
        : null;
      this.camera = data.camera && Number.isFinite(data.camera.zoom) ? U.clone(data.camera) : null;
      const usedIds = new Set();
      this.parts = (Array.isArray(data.parts) ? data.parts : []).map((p) => sanitizePart(p, usedIds)).filter(Boolean);
      const partIds = new Set(this.parts.map((p) => p.id));
      this.joints = (Array.isArray(data.joints) ? data.joints : []).map((j) => sanitizeJoint(j, partIds, usedIds)).filter(Boolean);
      return this;
    }

    static fromJSON(text) {
      let data;
      try {
        data = typeof text === 'string' ? JSON.parse(text) : text;
      } catch (e) {
        throw new Error('Файл повреждён: это не JSON');
      }
      if (!data || typeof data !== 'object' || !Array.isArray(data.parts)) throw new Error('В файле нет списка деталей');
      return new Scene(data);
    }

    toJSON() {
      return {
        format: FORMAT,
        version: VERSION,
        name: this.name,
        description: this.description,
        world: U.clone(this.world),
        challenge: this.challenge ? U.clone(this.challenge) : null,
        camera: this.camera ? U.clone(this.camera) : undefined,
        parts: U.clone(this.parts),
        joints: U.clone(this.joints),
      };
    }

    serialize(pretty) {
      return JSON.stringify(this.toJSON(), null, pretty ? 2 : 0);
    }

    clone() {
      return new Scene(this.toJSON());
    }

    part(id) {
      return this.parts.find((p) => p.id === id) || null;
    }

    joint(id) {
      return this.joints.find((j) => j.id === id) || null;
    }

    addPart(p) {
      this.parts.push(p);
      return p;
    }

    addJoint(j) {
      this.joints.push(j);
      return j;
    }

    /** Удаляет деталь вместе с её соединениями. Возвращает удалённые соединения. */
    removePart(id) {
      this.parts = this.parts.filter((p) => p.id !== id);
      const removed = this.joints.filter((j) => j.a === id || j.b === id);
      this.joints = this.joints.filter((j) => j.a !== id && j.b !== id);
      return removed;
    }

    removeJoint(id) {
      this.joints = this.joints.filter((j) => j.id !== id);
    }

    jointsOf(partId) {
      return this.joints.filter((j) => j.a === partId || j.b === partId);
    }

    /** Все детали, связанные с данной через любые соединения (механизм целиком) */
    connectedGroup(partId) {
      const seen = new Set([partId]);
      const stack = [partId];
      while (stack.length) {
        const id = stack.pop();
        for (const j of this.joints) {
          const other = j.a === id ? j.b : j.b === id ? j.a : null;
          if (other && !seen.has(other)) {
            seen.add(other);
            stack.push(other);
          }
        }
      }
      return seen;
    }

    /** Габариты всей сцены (для «показать всё») */
    bounds(poseOf) {
      const get = poseOf || ((p) => p);
      let b = null;
      for (const p of this.parts) {
        const bb = C.bounds(p, get(p));
        if (!b) b = Object.assign({}, bb);
        else {
          b.minX = Math.min(b.minX, bb.minX);
          b.minY = Math.min(b.minY, bb.minY);
          b.maxX = Math.max(b.maxX, bb.maxX);
          b.maxY = Math.max(b.maxY, bb.maxY);
        }
      }
      return b || { minX: 0, minY: 0, maxX: 1200, maxY: 700 };
    }

    /**
     * Габариты «интересной» части сцены: без очень широких неподвижных
     * деталей (земли), иначе вид получается слишком мелким.
     */
    focusBounds(poseOf) {
      const get = poseOf || ((p) => p);
      const wide = (p) => p.isStatic && (p.w || 0) > 1200;
      const parts = this.parts.filter((p) => !wide(p) && get(p));
      if (!parts.length) return this.bounds(poseOf);
      let b = null;
      for (const p of parts) {
        const bb = C.bounds(p, get(p));
        if (!b) b = Object.assign({}, bb);
        else {
          b.minX = Math.min(b.minX, bb.minX);
          b.minY = Math.min(b.minY, bb.minY);
          b.maxX = Math.max(b.maxX, bb.maxX);
          b.maxY = Math.max(b.maxY, bb.maxY);
        }
      }
      // показать немного земли под конструкцией
      for (const p of this.parts) {
        if (!wide(p) || !get(p)) continue;
        const gb = C.bounds(p, get(p));
        if (gb.minX < b.maxX && gb.maxX > b.minX && gb.minY >= b.maxY - 40) b.maxY = Math.max(b.maxY, Math.min(gb.maxY, gb.minY + 40));
      }
      return b;
    }

    /** Счётчики для испытаний: только детали, добавленные пользователем */
    userCounts() {
      const parts = this.parts.filter((p) => !p.locked && C.isBody(p));
      return {
        parts: parts.length,
        wheels: parts.filter((p) => p.type === 'wheel').length,
        byType: parts.reduce((acc, p) => ((acc[p.type] = (acc[p.type] || 0) + 1), acc), {}),
        joints: this.joints.filter((j) => !j.locked).length,
      };
    }

    /** Пустая сцена с землёй */
    static blank(name) {
      const s = new Scene({ name: name || 'Новая конструкция' });
      s.addPart(C.makePart('platform', 700, 640, { w: 2000, h: 80, name: 'Земля', color: '#56657a' }));
      return s;
    }
  }

  Scene.FORMAT = FORMAT;
  Scene.VERSION = VERSION;
  PL.Scene = Scene;

  /* ---------- История действий: отмена и повтор ---------- */
  class History {
    constructor(limit = 120) {
      this.limit = limit;
      this.undoStack = [];
      this.redoStack = [];
    }
    /** Запомнить состояние ДО изменения */
    record(snapshot) {
      if (this.undoStack[this.undoStack.length - 1] === snapshot) return;
      this.undoStack.push(snapshot);
      if (this.undoStack.length > this.limit) this.undoStack.shift();
      this.redoStack.length = 0;
    }
    undo(current) {
      if (!this.undoStack.length) return null;
      this.redoStack.push(current);
      return this.undoStack.pop();
    }
    redo(current) {
      if (!this.redoStack.length) return null;
      this.undoStack.push(current);
      return this.redoStack.pop();
    }
    clear() {
      this.undoStack.length = 0;
      this.redoStack.length = 0;
    }
    get canUndo() {
      return this.undoStack.length > 0;
    }
    get canRedo() {
      return this.redoStack.length > 0;
    }
  }
  PL.History = History;
})();
