/*
 * challenges.js — инженерные испытания.
 *
 * Каждое испытание описывает:
 *  - окружение (build) — заблокированные детали, которые нельзя менять;
 *  - ограничения (limits, allowed, rules) — что и сколько можно добавить;
 *  - проверку (check) — вызывается каждый кадр симуляции;
 *  - подсчёт очков (score) и решение-образец (solution).
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;

  /* ---------- общие проверки ---------- */

  /** Центр тела внутри прямоугольной зоны (деталь-цель) */
  function centerInside(sim, partId, zone) {
    const b = sim.body(partId);
    if (!b || !zone) return false;
    const lp = U.toLocal(zone, b.position);
    return Math.abs(lp.x) <= zone.w / 2 && Math.abs(lp.y) <= zone.h / 2;
  }

  function timer(state, key, cond, dt) {
    state[key] = cond ? (state[key] || 0) + dt : 0;
    return state[key];
  }

  function baseScore(def, res) {
    const lim = def.limits.parts || 10;
    const partsBonus = Math.max(0, lim - res.parts) * Math.round(600 / lim);
    const timeBonus = def.timeLimit ? Math.max(0, Math.round((def.timeLimit - res.time) * 30)) : 0;
    const score = 1000 + partsBonus + timeBonus;
    const stars = 1 + (res.parts <= def.goodParts ? 1 : 0) + (res.time <= def.goodTime ? 1 : 0);
    return { score, stars };
  }

  const LIST = [
    /* ====================== 1. Доставить шар ====================== */
    {
      id: 'deliver',
      title: 'Доставить шар',
      icon: 'target',
      summary: 'Проведи шар со стартовой полки в корзину.',
      goal: 'Жёлтый шар скатится с полки. Помоги ему перелететь через стену и попасть в корзину справа.',
      limits: { parts: 5, joints: 4 },
      timeLimit: 20,
      goodParts: 1,
      goodTime: 9,
      build() {
        const b = PL.kit.builder('Испытание: доставить шар');
        b.ground();
        b.ramp(40, 286, 300, 322, { h: 20, color: '#8a98aa', name: 'Стартовая полка' });
        b.box('platform', 680, 400, 720, 600, { color: '#6b7a8f', name: 'Стена' });
        b.box('platform', 1072, 500, 1088, 600, { color: '#8a98aa', name: 'Корзина' });
        b.box('platform', 1232, 350, 1248, 600, { color: '#8a98aa', name: 'Корзина' });
        b.box('goal', 1090, 510, 1230, 600, { name: 'Корзина' });
        b.add('ball', 70, 268, { r: 20, color: '#f2b134', role: 'target', name: 'Шар', mass: 1.3 });
        b.label('Старт', 80, 230, { size: 16, color: '#ffd84a' });
        b.label('Корзина', 1160, 470, { size: 16, color: '#3ddc84' });
        b.lockAll();
        return b;
      },
      solution(b) {
        b.ramp(305, 335, 1040, 410, { h: 18, color: '#c7a15d' });
      },
      check(ctx) {
        const ball = ctx.role('target');
        if (!ball || !ctx.sim.body(ball.id)) return { status: 'fail', text: 'Шар потерян' };
        const held = timer(ctx.state, 'in', centerInside(ctx.sim, ball.id, ctx.goal()), ctx.dt);
        if (held >= 0.5) return { status: 'success' };
        return { status: 'running', progress: held / 0.5, text: held > 0 ? 'Шар в корзине…' : 'Шар в пути' };
      },
      score(res) {
        return baseScore(this, res);
      },
    },

    /* ====================== 2. Построить мост ====================== */
    {
      id: 'bridge',
      title: 'Построить мост',
      icon: 'bridge',
      summary: 'Мост через пропасть должен выдержать падение груза 40 кг.',
      goal: 'Построй мост через пропасть из балок. Груз 40 кг упадёт сверху — он должен остаться на мосту 5 секунд.',
      limits: { parts: 10, joints: 4 },
      allowed: ['beam'],
      fixedSize: ['beam'],
      timeLimit: 8,
      goodParts: 4,
      goodTime: 99,
      build() {
        const b = PL.kit.builder('Испытание: построить мост');
        b.ground();
        b.box('platform', -100, 400, 400, 600, { color: '#6f7f63', name: 'Обрыв' });
        b.box('platform', 800, 400, 1300, 600, { color: '#6f7f63', name: 'Обрыв' });
        b.box('platform', 400, 590, 800, 600, { color: '#3a4656', name: 'Дно' });
        b.add('weight', 600, 150, { w: 60, h: 60, mass: 40, role: 'cargo', name: 'Груз' });
        b.label('Груз 40 кг', 600, 95, { size: 16, color: '#ffd84a' });
        b.label('Пропасть', 600, 560, { size: 16, color: '#9fb3c8' });
        b.lockAll();
        return b;
      },
      solution(b) {
        const xs = [330, 480, 630, 780];
        const beams = xs.map((x) => b.add('beam', x, 393, { w: 160, h: 14 }));
        for (let i = 0; i < beams.length - 1; i++) b.weld(beams[i], beams[i + 1], { x: xs[i] + 75, y: 393 });
      },
      check(ctx) {
        const cargo = ctx.role('cargo');
        const body = cargo && ctx.sim.body(cargo.id);
        if (!body) return { status: 'fail', text: 'Груз упал' };
        if (body.position.y > 480) return { status: 'fail', text: 'Груз провалился в пропасть' };
        if (ctx.time >= 5) {
          return body.position.y < 420 ? { status: 'success' } : { status: 'fail', text: 'Мост слишком сильно прогнулся' };
        }
        return { status: 'running', progress: ctx.time / 5, text: 'Мост держит: ' + U.fmt(ctx.time, 1) + ' / 5 с' };
      },
      score(res) {
        const r = baseScore(this, res);
        r.score += Math.max(0, 4 - res.joints) * 100;
        return r;
      },
    },

    /* ====================== 3. Цепная реакция ====================== */
    {
      id: 'chain',
      title: 'Цепная реакция',
      icon: 'chain',
      summary: 'Одно действие запускает цепочку событий до цели.',
      goal: 'Стартовый шар скатится с горки. Построй цепочку событий: вместе со стартовым шаром в движение должны прийти минимум три предмета, а финальный объект (не стартовый шар) — попасть в зелёную цель за стеной.',
      limits: { parts: 15, joints: 6 },
      timeLimit: 25,
      goodParts: 3,
      goodTime: 7,
      build() {
        const b = PL.kit.builder('Испытание: цепная реакция');
        b.ground();
        b.ramp(30, 196, 262, 296, { h: 16, color: '#8a98aa', name: 'Горка' });
        b.box('platform', 258, 296, 560, 316, { color: '#8a98aa', name: 'Полка' });
        b.box('platform', 1165, 480, 1195, 600, { color: '#6b7a8f', name: 'Стена' });
        b.box('platform', 1405, 300, 1435, 600, { color: '#6b7a8f', name: 'Стена' });
        b.box('goal', 1200, 550, 1400, 600, { name: 'Цель' });
        b.add('ball', 60, 186, { r: 18, color: '#f2b134', role: 'trigger', name: 'Стартовый шар' });
        b.label('Старт', 70, 140, { size: 16, color: '#ffd84a' });
        b.label('Цель', 1300, 520, { size: 16, color: '#3ddc84' });
        b.lockAll();
        return b;
      },
      solution(b) {
        // стартовый шар бьёт первый шар, тот — второй; второй скатывается по рампе через стену
        b.add('ball', 450, 278, { r: 18, restitution: 0.9, color: '#3fa7d6' });
        b.add('ball', 528, 278, { r: 18, restitution: 0.9, color: '#3fa7d6' });
        b.ramp(565, 335, 1150, 440, { h: 16, color: '#c7a15d' });
      },
      check(ctx) {
        const st = ctx.state;
        st.moved = st.moved || new Set();
        for (const p of ctx.sim.scene.parts) {
          if (p.locked && p.role !== 'trigger') continue;
          if (ctx.sim.velocity(p.id).speed > 0.3) st.moved.add(p.id);
        }
        const goal = ctx.goal();
        const trig = ctx.role('trigger');
        const hits = ctx.sim.scene.parts.filter((p) => !p.locked && p.type !== 'label' && ctx.sim.body(p.id) && !ctx.sim.body(p.id).isStatic && centerInside(ctx.sim, p.id, goal) && (!trig || p.id !== trig.id));
        const moved = st.moved.size;
        if (hits.length && moved >= 3) return { status: 'success' };
        return { status: 'running', progress: Math.min(1, moved / 3) * 0.6, text: 'Предметов в движении: ' + moved + (moved >= 3 ? ' ✓' : ' из 3') };
      },
      score(res) {
        const r = baseScore(this, res);
        r.score += Math.min(10, res.extra || 0) * 40;
        return r;
      },
      extra(ctx) {
        return ctx.state.moved ? ctx.state.moved.size : 0;
      },
    },

    /* ====================== 4. Создать транспорт ====================== */
    {
      id: 'vehicle',
      title: 'Создать транспорт',
      icon: 'car',
      summary: 'Машина должна проехать трассу с препятствиями до финиша.',
      goal: 'Собери машину и доведи её до финиша. Колёса крепятся к корпусу осью, мотор задаёт скорость и направление вращения.',
      limits: { parts: 8, joints: 6, wheels: 2 },
      timeLimit: 40,
      goodParts: 3,
      goodTime: 18,
      build() {
        const b = PL.kit.builder('Испытание: создать транспорт');
        b.ground(600, -300, 2800);
        b.wedge(600, 600, 200, 40, { isStatic: true, color: '#7f8f6b', name: 'Горка' });
        b.wedge(800, 600, 200, 40, { isStatic: true, flip: true, color: '#7f8f6b', name: 'Горка' });
        b.box('platform', 1250, 580, 1450, 600, { color: '#7f8f6b', name: 'Порог' });
        b.wedge(1700, 600, 260, 70, { isStatic: true, color: '#7f8f6b', name: 'Подъём' });
        b.box('platform', 1960, 530, 2160, 600, { color: '#7f8f6b', name: 'Плато' });
        b.wedge(2160, 600, 260, 70, { isStatic: true, flip: true, color: '#7f8f6b', name: 'Спуск' });
        b.box('goal', 2490, 380, 2620, 600, { name: 'Финиш' });
        b.box('platform', 2700, 300, 2740, 600, { color: '#6b7a8f', name: 'Стена' });
        b.label('Старт', 200, 380, { size: 18, color: '#ffd84a' });
        b.label('Финиш', 2555, 350, { size: 18, color: '#3ddc84' });
        b.lockAll();
        return b;
      },
      solution(b) {
        const body = b.add('block', 200, 520, { w: 180, h: 24, color: '#3fa7d6' });
        const w1 = b.add('wheel', 130, 556, { r: 32 });
        const w2 = b.add('wheel', 270, 556, { r: 32 });
        b.motor(w1, body, { x: 130, y: 556 }, 90, 70);
        b.motor(w2, body, { x: 270, y: 556 }, 90, 70);
      },
      check(ctx) {
        const goal = ctx.goal();
        const parts = ctx.sim.scene.parts.filter((p) => !p.locked && ctx.sim.body(p.id));
        if (!parts.length) return { status: 'running', progress: 0, text: 'Добавьте машину' };
        if (parts.some((p) => centerInside(ctx.sim, p.id, goal))) return { status: 'success' };
        const maxX = Math.max(...parts.map((p) => ctx.sim.body(p.id).position.x));
        return { status: 'running', progress: U.clamp((maxX - 200) / (goal.x - 200), 0, 1), text: 'Пройдено: ' + U.fmt(Math.max(0, maxX - 200) / 100, 1) + ' м из ' + U.fmt((goal.x - 200) / 100, 1) + ' м' };
      },
      score(res) {
        return baseScore(this, res);
      },
    },

    /* ====================== 5. Проверить устойчивость ====================== */
    {
      id: 'stability',
      title: 'Проверить устойчивость',
      icon: 'tower',
      summary: 'Конструкция должна удержать груз заданной массы 5 секунд.',
      goal: 'Груз упадёт сверху. Построй опору, которая удержит его в зелёной зоне 5 секунд. Детали нельзя закреплять, у соединений ограниченная прочность — 1500 Н.',
      limits: { parts: 8, joints: 6 },
      allowed: ['block', 'beam', 'ball', 'wheel', 'wedge', 'weight'],
      noStatic: true,
      jointStrength: 1500,
      timeLimit: 14,
      goodParts: 3,
      goodTime: 99,
      options: [{ key: 'mass', label: 'Масса груза', values: [10, 30, 60, 100], unit: 'кг', default: 30 }],
      build(opts) {
        const mass = (opts && opts.mass) || 30;
        const b = PL.kit.builder('Испытание: проверить устойчивость');
        b.ground();
        b.box('goal', 470, 160, 730, 420, { name: 'Зона удержания' });
        b.add('weight', 600, 200, { w: 80, h: 40, mass, role: 'cargo', name: 'Груз' });
        b.label('Груз ' + mass + ' кг', 600, 130, { size: 16, color: '#ffd84a' });
        b.label('Высота опоры не меньше 1,8 м', 600, 445, { size: 14, color: '#3ddc84' });
        b.lockAll();
        return b;
      },
      solution(b) {
        b.box('block', 520, 430, 560, 600, { color: '#d39a5c' });
        b.box('block', 640, 430, 680, 600, { color: '#d39a5c' });
        b.box('beam', 505, 416, 695, 430, { color: '#c7a15d' });
      },
      check(ctx) {
        const cargo = ctx.role('cargo');
        const body = cargo && ctx.sim.body(cargo.id);
        if (!body) return { status: 'fail', text: 'Груз потерян' };
        if (body.position.y > 560) return { status: 'fail', text: 'Груз упал на землю' };
        if (ctx.time < 1.2) return { status: 'running', progress: 0, text: 'Груз падает…' };
        const held = timer(ctx.state, 'hold', centerInside(ctx.sim, cargo.id, ctx.goal()), ctx.dt);
        if (held >= 5) return { status: 'success' };
        return { status: 'running', progress: held / 5, text: 'Удержание: ' + U.fmt(held, 1) + ' / 5 с' };
      },
      score(res) {
        const r = baseScore(this, res);
        const mass = (res.options && res.options.mass) || 30;
        r.score = Math.round(r.score * (0.7 + mass / 100));
        r.stars = Math.min(3, r.stars + (mass >= 60 ? 1 : 0));
        return r;
      },
    },

    /* ====================== 6. Оптимизировать решение ====================== */
    {
      id: 'speedrun',
      title: 'Оптимизировать решение',
      icon: 'timer',
      summary: 'Доставь шар к цели как можно быстрее и меньшим числом деталей.',
      goal: 'Шар должен попасть в цель как можно быстрее. Очки начисляются за время и за экономию деталей — побей свой рекорд!',
      limits: { parts: 6, joints: 4 },
      timeLimit: 20,
      goodParts: 1,
      goodTime: 4,
      build() {
        const b = PL.kit.builder('Испытание: оптимизировать решение');
        b.ground();
        b.ramp(40, 190, 240, 224, { h: 20, color: '#8a98aa', name: 'Старт' });
        b.box('goal', 1180, 520, 1320, 600, { name: 'Цель' });
        b.box('platform', 1320, 330, 1350, 600, { color: '#6b7a8f', name: 'Стена' });
        b.add('ball', 70, 172, { r: 18, color: '#f2b134', role: 'target', name: 'Шар' });
        b.label('Старт', 80, 140, { size: 16, color: '#ffd84a' });
        b.label('Цель', 1250, 490, { size: 16, color: '#3ddc84' });
        b.lockAll();
        return b;
      },
      solution(b) {
        b.ramp(220, 235, 1170, 548, { h: 16, color: '#c7a15d' });
      },
      check(ctx) {
        const ball = ctx.role('target');
        if (!ball || !ctx.sim.body(ball.id)) return { status: 'fail', text: 'Шар потерян' };
        if (centerInside(ctx.sim, ball.id, ctx.goal())) return { status: 'success' };
        return { status: 'running', progress: Math.min(1, ctx.time / 10), text: 'Время: ' + U.fmt(ctx.time, 2) + ' с' };
      },
      score(res) {
        const score = Math.max(100, Math.round(3000 - res.time * 250 + Math.max(0, 6 - res.parts) * 120));
        const stars = 1 + (res.time <= 4.6 ? 1 : 0) + (res.time <= this.goodTime ? 1 : 0);
        return { score, stars };
      },
    },
  ];

  const Challenges = {
    list: LIST,
    get: (id) => LIST.find((c) => c.id === id) || null,

    /** Сцена-окружение испытания (JSON) */
    environment(id, options) {
      const def = Challenges.get(id);
      const opts = Challenges.defaultOptions(def, options);
      const b = def.build(opts);
      b.scene.name = def.title;
      b.scene.description = def.goal;
      b.scene.challenge = { id, options: opts };
      return b;
    },

    /** Окружение + решение-образец */
    solution(id, options) {
      const def = Challenges.get(id);
      const b = Challenges.environment(id, options);
      def.solution(b);
      Challenges.applyRules(def, b.scene);
      b.scene.name = def.title + ' — решение';
      return b.json();
    },

    defaultOptions(def, options) {
      const opts = Object.assign({}, options || {});
      for (const o of def.options || []) if (opts[o.key] === undefined) opts[o.key] = o.default;
      return opts;
    },

    /** Принудительные правила испытания для деталей пользователя */
    applyRules(def, scene) {
      for (const p of scene.parts) {
        if (p.locked) continue;
        if (def.noStatic) p.isStatic = false;
        if (def.fixedSize && def.fixedSize.includes(p.type)) p.lockSize = true;
      }
      for (const j of scene.joints) {
        if (!j.locked && def.jointStrength) j.strength = def.jointStrength;
      }
    },

    /** Можно ли добавить деталь этого типа (null — можно, иначе текст причины) */
    canAddPart(def, scene, type) {
      if (!def) return null;
      if (type === 'label') return null;
      if (type === 'goal') return 'В испытании нельзя добавлять цели';
      if (def.allowed && !def.allowed.includes(type)) return 'В этом испытании можно использовать только: ' + def.allowed.map((t) => PL.catalog.PARTS[t].label.toLowerCase()).join(', ');
      const c = scene.userCounts();
      if (def.limits.parts !== undefined && c.parts >= def.limits.parts) return 'Достигнут предел деталей: ' + def.limits.parts;
      if (type === 'wheel' && def.limits.wheels !== undefined && c.wheels >= def.limits.wheels) return 'Достигнут предел колёс: ' + def.limits.wheels;
      return null;
    },

    canAddJoint(def, scene) {
      if (!def) return null;
      const c = scene.userCounts();
      if (def.limits.joints !== undefined && c.joints >= def.limits.joints) return 'Достигнут предел соединений: ' + def.limits.joints;
      return null;
    },
  };

  /**
   * Прохождение испытания: создаётся при запуске симуляции,
   * update() вызывается каждый кадр и возвращает текущее состояние.
   */
  class Run {
    constructor(def, designScene) {
      this.def = def;
      this.state = {};
      this.status = 'running';
      this.last = { status: 'running', progress: 0, text: 'Испытание началось' };
      this.result = null;
      this.lastTime = 0;
      this.counts = designScene.userCounts();
      this.options = (designScene.challenge && designScene.challenge.options) || {};
    }

    update(sim) {
      if (this.status !== 'running') return this.last;
      const time = sim.time / 1000;
      const dt = time - this.lastTime;
      if (dt <= 0) return this.last;
      this.lastTime = time;
      const ctx = {
        sim,
        time,
        dt,
        state: this.state,
        role: (r) => sim.scene.parts.find((p) => p.role === r) || null,
        goal: () => sim.scene.parts.find((p) => p.type === 'goal') || null,
      };
      let r = this.def.check(ctx);
      if (r.status === 'running' && this.def.timeLimit && time > this.def.timeLimit) r = { status: 'fail', text: 'Время вышло' };
      this.last = r;
      if (r.status === 'success') {
        this.status = 'success';
        const res = {
          time: U.round(time, 2),
          parts: this.counts.parts,
          joints: this.counts.joints,
          options: this.options,
          extra: this.def.extra ? this.def.extra(ctx) : 0,
        };
        Object.assign(res, this.def.score(res));
        this.result = res;
      } else if (r.status === 'fail') {
        this.status = 'fail';
        this.result = { reason: r.text || 'Не получилось', time: U.round(time, 2) };
      }
      return r;
    }
  }

  Challenges.Run = Run;
  PL.challenges = Challenges;
})();
