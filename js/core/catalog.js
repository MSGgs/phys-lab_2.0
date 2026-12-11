/*
 * catalog.js — каталог деталей и соединений.
 * Здесь описано, ЧТО можно построить: значения по умолчанию, формы, подписи.
 * Ни отрисовки, ни физики здесь нет — только данные и геометрия форм.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;

  /** Детали (физические тела и особые объекты) */
  const PARTS = {
    block: {
      label: 'Блок', shape: 'rect', w: 60, h: 60, density: 0.001,
      restitution: 0.1, friction: 0.6, frictionAir: 0.002, color: '#d39a5c',
      desc: 'Прямоугольный объект: падает, сталкивается, опирается.',
    },
    ball: {
      label: 'Шар', shape: 'circle', r: 22, density: 0.001,
      restitution: 0.6, friction: 0.3, frictionAir: 0.001, color: '#e0533f',
      desc: 'Катится, падает, отскакивает и сталкивается.',
    },
    platform: {
      label: 'Платформа', shape: 'rect', w: 320, h: 20, density: 0.002,
      restitution: 0.1, friction: 0.7, frictionAir: 0.01, isStatic: true, color: '#8a98aa',
      desc: 'Неподвижная поверхность для опоры и движения объектов.',
    },
    weight: {
      label: 'Груз', shape: 'rect', w: 50, h: 50, density: 0.008,
      restitution: 0.02, friction: 0.8, frictionAir: 0.002, color: '#4b5563',
      desc: 'Тяжёлый объект для давления и балансировки.',
    },
    beam: {
      label: 'Балка', shape: 'rect', w: 160, h: 14, density: 0.0015,
      restitution: 0.05, friction: 0.7, frictionAir: 0.002, color: '#c7a15d',
      desc: 'Длинная деталь для мостов, рычагов и рам.',
    },
    wheel: {
      label: 'Колесо', shape: 'circle', r: 30, density: 0.0012,
      restitution: 0.15, friction: 0.95, frictionAir: 0.001, color: '#2b2f36',
      desc: 'Поставьте на корпус — колесо само прикрепится осью.',
    },
    wedge: {
      label: 'Клин', shape: 'tri', w: 140, h: 70, density: 0.001,
      restitution: 0.05, friction: 0.6, frictionAir: 0.002, color: '#7fa86b',
      desc: 'Треугольник: рампа, горка или опора рычага.',
    },
    goal: {
      label: 'Цель', shape: 'rect', w: 120, h: 100, special: true, sensor: true,
      isStatic: true, color: '#3ddc84',
      desc: 'Датчик: подсвечивается, когда в него попадает тело.',
    },
    label: {
      label: 'Надпись', shape: 'text', special: true, text: 'Надпись', size: 18, color: '#ffffff',
      desc: 'Текстовая подпись на холсте, не участвует в физике.',
    },
  };

  /** Соединения. Мотор — это шарнир с включённым двигателем. */
  const JOINTS = {
    hinge: {
      label: 'Шарнир', clicks: 1,
      desc: 'Клик по месту, где перекрываются две детали. Клик по одной детали — крепление к фону.',
    },
    motor: {
      label: 'Мотор', clicks: 1,
      desc: 'Шарнир с двигателем. Кликните по центру колеса, стоящего на корпусе.',
    },
    weld: {
      label: 'Сварка', clicks: 1,
      desc: 'Жёстко скрепляет две детали в одну конструкцию.',
    },
    spring: {
      label: 'Пружина', clicks: 2,
      desc: 'Кликните по первой детали, затем по второй (или по фону).',
    },
    rope: {
      label: 'Верёвка', clicks: 2,
      desc: 'Не даёт деталям разойтись дальше своей длины. Два клика.',
    },
  };

  const COLORS = ['#d39a5c', '#c7a15d', '#e0533f', '#f2b134', '#7fa86b', '#3fa7d6', '#8e6bd8', '#e86fa6', '#8a98aa', '#4b5563', '#2b2f36', '#f4f4f0'];

  const C = {
    PARTS,
    JOINTS,
    COLORS,
    isBody: (part) => !!PARTS[part.type] && !PARTS[part.type].special,
    isCircle: (part) => PARTS[part.type] && PARTS[part.type].shape === 'circle',

    area(part) {
      const def = PARTS[part.type];
      if (!def) return 1;
      if (def.shape === 'circle') return Math.PI * part.r * part.r;
      if (def.shape === 'tri') return (part.w * part.h) / 2;
      return part.w * part.h;
    },

    /** Вершины треугольника относительно центра масс (как их создаст Matter) */
    triVerts(part) {
      const w = part.w;
      const h = part.h;
      // прямой угол справа снизу; flip отражает клин по горизонтали
      let pts = [
        { x: (-2 * w) / 3, y: h / 3 },
        { x: w / 3, y: h / 3 },
        { x: w / 3, y: (-2 * h) / 3 },
      ];
      if (part.flip) pts = pts.map((p) => ({ x: -p.x, y: p.y })).reverse();
      return pts;
    },

    /** Локальный контур детали (для прямоугольников и треугольников) */
    localPoly(part) {
      const def = PARTS[part.type];
      if (def.shape === 'tri') return C.triVerts(part);
      const hw = part.w / 2;
      const hh = part.h / 2;
      return [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
    },

    /** Габариты детали в мире (AABB) для позы pose */
    bounds(part, pose) {
      const def = PARTS[part.type];
      if (!def) return { minX: pose.x, minY: pose.y, maxX: pose.x, maxY: pose.y };
      if (def.shape === 'circle') {
        return { minX: pose.x - part.r, minY: pose.y - part.r, maxX: pose.x + part.r, maxY: pose.y + part.r };
      }
      if (def.shape === 'text') {
        const w = (part.text || '').length * part.size * 0.55;
        return { minX: pose.x - w / 2, minY: pose.y - part.size / 2, maxX: pose.x + w / 2, maxY: pose.y + part.size / 2 };
      }
      const pts = C.localPoly(part).map((p) => U.toWorld(pose, p));
      return {
        minX: Math.min(...pts.map((p) => p.x)),
        minY: Math.min(...pts.map((p) => p.y)),
        maxX: Math.max(...pts.map((p) => p.x)),
        maxY: Math.max(...pts.map((p) => p.y)),
      };
    },

    /** Создать новую деталь со всеми полями по умолчанию */
    makePart(type, x, y, props) {
      const def = PARTS[type];
      if (!def) throw new Error('Неизвестная деталь: ' + type);
      const p = {
        id: U.uid('p'),
        type,
        x,
        y,
        angle: 0,
        color: def.color,
      };
      if (def.shape === 'text') {
        p.text = def.text;
        p.size = def.size;
      } else {
        if (def.shape === 'circle') p.r = def.r;
        else {
          p.w = def.w;
          p.h = def.h;
        }
        p.isStatic = !!def.isStatic;
        p.restitution = def.restitution !== undefined ? def.restitution : 0;
        p.friction = def.friction !== undefined ? def.friction : 0.5;
        p.frictionAir = def.frictionAir !== undefined ? def.frictionAir : 0.002;
        p.fixedRotation = false;
        p.ghost = false;
        p.vx = 0;
        p.vy = 0;
        p.trail = false;
        if (def.shape === 'tri') p.flip = false;
      }
      Object.assign(p, props || {});
      if (def.density && p.mass === undefined) p.mass = U.round(def.density * C.area(p), 2);
      return p;
    },

    /** Создать соединение со значениями по умолчанию */
    makeJoint(type, props) {
      const j = {
        id: U.uid('j'),
        type: type === 'motor' ? 'hinge' : type,
        a: null,
        b: null,
        la: { x: 0, y: 0 },
        lb: { x: 0, y: 0 },
        strength: 0,
        collide: type === 'spring' || type === 'rope',
      };
      if (j.type === 'hinge') j.motor = { enabled: type === 'motor', rpm: 60, power: 60 };
      if (j.type === 'spring') {
        j.stiffness = 0.02;
        j.damping = 0.02;
        j.length = 100;
        j.autoLength = true;
      }
      if (j.type === 'rope') {
        j.length = 100;
        j.autoLength = true;
      }
      Object.assign(j, props || {});
      return j;
    },

    jointLabel(j) {
      if (j.type === 'hinge' && j.motor && j.motor.enabled) return 'Мотор';
      return (JOINTS[j.type] && JOINTS[j.type].label) || j.type;
    },
  };

  PL.catalog = C;
})();
