/*
 * utils.js — общие помощники: векторы, преобразования координат, единицы измерения.
 *
 * Все модули приложения складываются в одно пространство имён window.PL,
 * поэтому проект работает и с диска (file://), и с веб-сервера без сборки.
 */
(function () {
  'use strict';
  const PL = (window.PL = window.PL || {});

  let counter = 0;

  const U = {
    /** Уникальный короткий идентификатор: p_xxxx, j_xxxx */
    uid(prefix) {
      counter += 1;
      return prefix + '_' + Date.now().toString(36).slice(-4) + counter.toString(36) + Math.random().toString(36).slice(2, 5);
    },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    deg: (r) => (r * 180) / Math.PI,
    rad: (d) => (d * Math.PI) / 180,
    round(v, digits = 2) {
      const k = 10 ** digits;
      return Math.round(v * k) / k;
    },
    clone: (o) => JSON.parse(JSON.stringify(o)),
    /** Число или значение по умолчанию (защита от NaN при импорте JSON) */
    num(v, fallback) {
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    },
    normAngle(a) {
      let r = a % (Math.PI * 2);
      if (r > Math.PI) r -= Math.PI * 2;
      if (r < -Math.PI) r += Math.PI * 2;
      return r;
    },

    /* ---------- векторы ---------- */
    v: (x, y) => ({ x, y }),
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
    sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
    scale: (a, s) => ({ x: a.x * s, y: a.y * s }),
    len: (a) => Math.hypot(a.x, a.y),
    dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    cross: (a, b) => a.x * b.y - a.y * b.x,
    rot(p, ang) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
    },
    /** Локальная точка детали → мировая точка */
    toWorld(pose, local) {
      const r = U.rot(local, pose.angle);
      return { x: pose.x + r.x, y: pose.y + r.y };
    },
    /** Мировая точка → локальная точка детали */
    toLocal(pose, world) {
      return U.rot({ x: world.x - pose.x, y: world.y - pose.y }, -pose.angle);
    },
    /** Расстояние от точки p до отрезка ab */
    segDist(p, a, b) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    },
    pointInPoly(p, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
      return inside;
    },
    escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },
    debounce(fn, ms) {
      let t = 0;
      return function (...args) {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, args), ms);
      };
    },
    fmt(v, digits = 2) {
      if (!Number.isFinite(v)) return '—';
      const t = v.toFixed(digits);
      if (/^-0[.,]?0*$/.test(t)) return t.slice(1).replace('.', ','); // без «−0»
      return t.replace('.', ',').replace('-', '−');
    },
  };

  /*
   * Единицы измерения.
   * Matter.js работает в пикселях и миллисекундах. Договоримся, что 100 px = 1 м,
   * масса тела Matter = килограммы. Тогда ускорение 0.001 px/мс² = 10 м/с²,
   * а сила в единицах Matter (кг·px/мс²) × 10 000 = ньютоны.
   */
  U.UNITS = {
    PX_PER_M: 100,
    /** скорость Matter (px за базовый шаг 16,67 мс) → м/с */
    velToMs: (v) => (v * 60) / 100,
    msToVel: (ms) => (ms * 100) / 60,
    /** угловая скорость Matter (рад за базовый шаг) → об/мин */
    angVelToRpm: (w) => (w * 60 * 60) / (2 * Math.PI),
    rpmToAngVel: (rpm) => (rpm * 2 * Math.PI) / 60 / 60,
    forceToN: (f) => f * 10000,
    pxToM: (px) => px / 100,
    mToPx: (m) => m * 100,
  };

  PL.util = U;
})();
