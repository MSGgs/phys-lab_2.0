/*
 * presets.js — галерея готовых механизмов (примеры).
 * Каждый пример — функция, которая строит сцену через PL.kit.
 */
(function () {
  'use strict';
  const PL = window.PL;

  const EXAMPLES = [
    /* ---------------- Пример 1. Поршень ДВС ---------------- */
    {
      id: 'engine',
      title: 'Пример 1. Поршень ДВС',
      summary: 'Кривошипно-шатунный механизм: маховик, шатун и поршень в цилиндре. Газ в камере сжимается и расширяется.',
      build() {
        const b = PL.kit.builder('Пример 1. Поршень ДВС', 'Кривошипно-шатунный механизм, как в двигателе внутреннего сгорания. Мотор-стартер вращает коленвал с маховиком, шатун двигает поршень в цилиндре, шарики в камере сгорания изображают газ. Попробуйте поменять обороты мотора, остановить его или толкнуть маховик рукой.');
        const C = { x: 600, y: 470 }; // ось коленвала
        const R = 45; // радиус кривошипа
        const L = 170; // длина шатуна
        b.box('platform', 430, 565, 770, 600, { color: '#56657a', name: 'Станина' });
        b.box('platform', 588, 546, 612, 565, { color: '#56657a', name: 'Опора вала' });
        // цилиндр: стенки и головка
        b.box('platform', 540, 100, 562, 380, { color: '#7d8da1', name: 'Стенка цилиндра' });
        b.box('platform', 638, 100, 660, 380, { color: '#7d8da1', name: 'Стенка цилиндра' });
        b.box('platform', 520, 82, 680, 104, { color: '#6b7a8f', name: 'Головка цилиндра' });
        b.box('platform', 592, 60, 608, 82, { color: '#f2b134', name: 'Свеча' });
        // маховик (кривошип) — колесо на моторе, закреплённом на фоне
        const fly = b.add('wheel', C.x, C.y, { r: 70, color: '#3a4350', name: 'Маховик', mass: 12 });
        b.motor(fly, null, C, 80, 90);
        // шатун
        const pin = { x: C.x, y: C.y - R };
        const top = { x: C.x, y: C.y - R - L };
        const rod = b.add('beam', C.x, (pin.y + top.y) / 2, { w: L + 18, h: 16, angle: Math.PI / 2, color: '#b9c3cf', mass: 1.2, name: 'Шатун' });
        b.hinge(rod, fly, pin);
        // поршень: без вращения, почти без трения о стенки
        const piston = b.add('block', C.x, top.y, { w: 74, h: 56, fixedRotation: true, friction: 0.02, mass: 2, color: '#c9ced6', name: 'Поршень' });
        b.hinge(piston, rod, top);
        // «газ» в камере сгорания
        const gas = [[578, 125], [600, 125], [622, 125], [589, 150], [611, 150], [578, 175], [622, 175]];
        for (const [x, y] of gas) b.add('ball', x, y, { r: 7, restitution: 1, friction: 0, frictionAir: 0, mass: 0.02, color: '#ff8a5c', name: 'Газ' });
        b.label('Цилиндр', 735, 160, { size: 16 });
        b.label('Камера сгорания', 735, 135, { size: 13, color: '#ffb38a' });
        b.label('Поршень', 735, 230, { size: 16 });
        b.label('Шатун', 735, 330, { size: 16 });
        b.label('Коленвал и маховик', 790, 450, { size: 16 });
        b.label('Мотор-стартер: 80 об/мин', 790, 475, { size: 13, color: '#ff9f6b' });
        return b.json();
      },
    },

    /* ---------------- Колыбель Ньютона ---------------- */
    {
      id: 'cradle',
      title: 'Колыбель Ньютона',
      summary: 'Пять шаров на верёвках: импульс передаётся через цепочку соударений.',
      build() {
        const b = PL.kit.builder('Колыбель Ньютона', 'Шары на верёвках с упругостью 1 и без трения. Импульс крайнего шара передаётся через всю цепочку. Оттащите шар рукой во время симуляции.');
        const frame = b.box('platform', 270, 142, 930, 158, { color: '#7d8da1', name: 'Рама' });
        b.box('platform', 270, 158, 286, 470, { color: '#7d8da1', name: 'Стойка' });
        b.box('platform', 914, 158, 930, 470, { color: '#7d8da1', name: 'Стойка' });
        b.box('platform', 230, 470, 970, 490, { color: '#56657a', name: 'Основание' });
        const r = 22;
        const L = 220;
        const gap = r * 2 + 0.6;
        for (let i = 0; i < 5; i++) {
          const ax = 600 + (i - 2) * gap;
          const angle = i === 0 ? (-50 * Math.PI) / 180 : 0;
          const x = ax + Math.sin(angle) * L;
          const y = 158 + Math.cos(angle) * L;
          const ball = b.add('ball', x, y, { r, restitution: 1, friction: 0, frictionAir: 0, fixedRotation: true, mass: 2, color: '#c9ced6', name: 'Шар ' + (i + 1) });
          b.rope(ball, { x, y }, frame, { x: ax, y: 158 });
        }
        b.label('Импульс передаётся по цепочке', 600, 110, { size: 16 });
        return b.json();
      },
    },

    /* ---------------- Машина ---------------- */
    {
      id: 'car',
      title: 'Машина с мотором',
      summary: 'Корпус, две оси с моторами и трасса с качелями-мостом и ящиками.',
      build() {
        const b = PL.kit.builder('Машина с мотором', 'Колёса соединены с корпусом осями-моторами. Выберите ось, чтобы изменить обороты и мощность, или поменяйте знак оборотов, чтобы поехать назад.');
        b.ground(600, -300, 2600);
        const body = b.add('block', 250, 505, { w: 200, h: 26, color: '#3fa7d6', name: 'Корпус' });
        const cab = b.add('block', 225, 467, { w: 90, h: 50, color: '#62b9e3', name: 'Кабина' });
        b.weld(cab, body, { x: 205, y: 492 });
        b.weld(cab, body, { x: 245, y: 492 });
        const w1 = b.add('wheel', 175, 545, { r: 34, name: 'Колесо' });
        const w2 = b.add('wheel', 325, 545, { r: 34, name: 'Колесо' });
        b.motor(w1, body, { x: 175, y: 545 }, 70, 70);
        b.motor(w2, body, { x: 325, y: 545 }, 70, 70);
        b.wedge(600, 600, 180, 40, { isStatic: true, color: '#7f8f6b' });
        b.wedge(780, 600, 180, 40, { isStatic: true, flip: true, color: '#7f8f6b' });
        // качели-мост на оси
        b.box('platform', 1188, 560, 1212, 600, { color: '#56657a', name: 'Опора' });
        const tilt = -Math.asin(46 / 170);
        const seesaw = b.add('beam', 1200, 545, { w: 340, h: 16, angle: tilt, color: '#c7a15d', name: 'Качели' });
        b.hinge(seesaw, null, { x: 1200, y: 545 });
        for (let i = 0; i < 3; i++) b.add('block', 1650, 570 - i * 60, { w: 56, h: 56, mass: 1.2, color: '#d39a5c' });
        b.label('Качели', 1200, 470, { size: 16 });
        b.label('Ящики', 1650, 400, { size: 16 });
        return b.json();
      },
    },

    /* ---------------- Катапульта ---------------- */
    {
      id: 'catapult',
      title: 'Катапульта',
      summary: 'Рычаг на оси: падающий груз подбрасывает шар в корзину.',
      build() {
        const b = PL.kit.builder('Катапульта', 'Рычаг закреплён шарниром на фоне. Груз падает на короткое плечо, длинное плечо поднимается и бросает шар через верх — назад, в корзину. Попробуйте поменять массу груза, высоту падения или положение корзины.');
        b.ground(600, -1000, 1400);
        const pivot = { x: 500, y: 490 };
        b.box('platform', 488, 508, 512, 600, { color: '#56657a', name: 'Стойка' });
        const tilt = Math.asin(95 / 300);
        const d = { x: Math.cos(tilt), y: Math.sin(tilt) }; // вдоль рычага вправо
        const n = { x: Math.sin(tilt), y: -Math.cos(tilt) }; // нормаль вверх
        const at = (s, h) => ({ x: pivot.x + d.x * s + n.x * h, y: pivot.y + d.y * s + n.y * h });
        const c = at(100, 0);
        const lever = b.add('beam', c.x, c.y, { w: 420, h: 16, angle: tilt, mass: 4, color: '#c7a15d', name: 'Рычаг' });
        b.hinge(lever, null, pivot);
        const sp = at(294, 8 + 14);
        const stop = b.add('block', sp.x, sp.y, { w: 10, h: 28, angle: tilt, mass: 1, color: '#a0835a', name: 'Упор' });
        b.weld(stop, lever, at(294, 8));
        const bp = at(266, 8 + 20.5);
        b.add('ball', bp.x, bp.y, { r: 20, mass: 1, restitution: 0.3, color: '#e0533f', name: 'Снаряд', trail: true });
        const endL = at(-100, 0);
        b.add('weight', endL.x + 10, 100, { w: 50, h: 50, mass: 25, name: 'Груз' });
        b.box('platform', -400, 470, -384, 600, { color: '#8a98aa' });
        b.box('platform', -224, 535, -208, 600, { color: '#8a98aa' });
        b.box('goal', -384, 500, -224, 600, { name: 'Корзина' });
        b.label('Груз 25 кг', endL.x + 10, 50, { size: 16, color: '#ffd84a' });
        b.label('Корзина', -304, 440, { size: 16, color: '#3ddc84' });
        return b.json();
      },
    },

    /* ---------------- Подвесной мост ---------------- */
    {
      id: 'bridge',
      title: 'Подвесной мост',
      summary: 'Настил из балок на шарнирах держится на тросах. По мосту едет машина.',
      build() {
        const b = PL.kit.builder('Подвесной мост', 'Настил — цепочка балок на шарнирах, тросы-верёвки держат каждый узел. Включите «Нагрузку на соединения», чтобы увидеть, как распределяются силы, когда по мосту едет машина.');
        b.ground(700, -400, 1900);
        const left = b.box('platform', -300, 450, 300, 700, { color: '#6f7f63', name: 'Берег' });
        const right = b.box('platform', 1100, 450, 1700, 700, { color: '#6f7f63', name: 'Берег' });
        b.box('platform', 285, 150, 305, 450, { color: '#7d8da1', name: 'Пилон', ghost: true });
        b.box('platform', 1095, 150, 1115, 450, { color: '#7d8da1', name: 'Пилон', ghost: true });
        const n = 6;
        const span = 800;
        const seg = span / n;
        const beams = [];
        for (let i = 0; i < n; i++) beams.push(b.add('beam', 300 + seg * (i + 0.5), 458, { w: seg + 8, h: 16, color: '#c7a15d', mass: 3 }));
        b.hinge(beams[0], left, { x: 300, y: 458 });
        b.hinge(beams[n - 1], right, { x: 1100, y: 458 });
        for (let i = 0; i < n - 1; i++) {
          const p = { x: 300 + seg * (i + 1), y: 458 };
          b.hinge(beams[i + 1], beams[i], p);
          const anchor = i < (n - 1) / 2 ? { x: 295, y: 160 } : { x: 1105, y: 160 };
          b.rope(beams[i + 1], p, null, anchor);
        }
        const body = b.add('block', 120, 394, { w: 150, h: 22, color: '#3fa7d6', name: 'Машина' });
        const w1 = b.add('wheel', 65, 423, { r: 26 });
        const w2 = b.add('wheel', 175, 423, { r: 26 });
        b.motor(w1, body, { x: 65, y: 423 }, 60, 60);
        b.motor(w2, body, { x: 175, y: 423 }, 60, 60);
        b.label('Тросы держат каждый узел настила', 700, 120, { size: 16 });
        return b.json();
      },
    },

    /* ---------------- Пружины ---------------- */
    {
      id: 'springs',
      title: 'Пружинные осцилляторы',
      summary: 'Грузы на пружинах разной жёсткости и пружинный трамплин.',
      build() {
        const b = PL.kit.builder('Пружинные осцилляторы', 'Три одинаковых груза на пружинах разной жёсткости колеблются с разной частотой. Правая пружина с демпфером быстро успокаивается. Справа — трамплин на пружинах.');
        b.ground();
        const top = b.box('platform', 160, 100, 760, 116, { color: '#7d8da1', name: 'Балка' });
        const cfg = [
          { x: 240, k: 0.004, d: 0, label: 'мягкая' },
          { x: 420, k: 0.012, d: 0, label: 'средняя' },
          { x: 600, k: 0.04, d: 0.06, label: 'жёсткая + демпфер' },
        ];
        for (const c of cfg) {
          const w = b.add('weight', c.x, 330, { w: 50, h: 50, mass: 10 });
          b.spring(w, { x: c.x, y: 305 }, top, { x: c.x, y: 116 }, { stiffness: c.k, damping: c.d, length: 140 });
          b.label(c.label, c.x, 420, { size: 14 });
        }
        // трамплин
        b.box('platform', 900, 560, 1140, 600, { color: '#56657a', name: 'Основание' });
        const plate = b.add('block', 1020, 470, { w: 200, h: 16, mass: 2, fixedRotation: true, color: '#c7a15d', name: 'Трамплин' });
        b.spring(plate, { x: 940, y: 478 }, null, { x: 940, y: 560 }, { stiffness: 0.05, damping: 0.01 });
        b.spring(plate, { x: 1100, y: 478 }, null, { x: 1100, y: 560 }, { stiffness: 0.05, damping: 0.01 });
        b.add('ball', 1020, 160, { r: 22, mass: 1.5, restitution: 0.5, color: '#e0533f', trail: true });
        b.label('Трамплин', 1020, 620, { size: 14 });
        return b.json();
      },
    },

    /* ---------------- Двойной маятник ---------------- */
    {
      id: 'pendulum',
      title: 'Двойной маятник',
      summary: 'Хаотическая система из двух звеньев. След показывает траекторию.',
      build() {
        const b = PL.kit.builder('Двойной маятник', 'Два звена на шарнирах. Движение хаотично: крошечное изменение начального положения полностью меняет траекторию. Сравните два маятника, отличающиеся на 1°.');
        const make = (cx, dAng, color) => {
          const a = dAng;
          const p0 = { x: cx, y: 220 };
          const L1 = 160;
          const L2 = 140;
          const d1 = { x: Math.cos(a), y: Math.sin(a) };
          const p1 = { x: p0.x + d1.x * L1, y: p0.y + d1.y * L1 };
          const p2 = { x: p1.x + d1.x * L2, y: p1.y + d1.y * L2 };
          const arm1 = b.add('beam', (p0.x + p1.x) / 2, (p0.y + p1.y) / 2, { w: L1 + 16, h: 12, angle: a, mass: 1, color: '#c7a15d' });
          const arm2 = b.add('beam', (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, { w: L2 + 16, h: 12, angle: a, mass: 1, color: color });
          b.hinge(arm1, null, p0);
          b.hinge(arm2, arm1, p1);
          const tip = b.add('ball', p2.x, p2.y, { r: 10, mass: 0.6, color, trail: true });
          b.weld(tip, arm2, p2);
        };
        make(400, -0.2, '#e86fa6');
        make(900, -0.2 + Math.PI / 180, '#3fa7d6');
        b.label('Начальный угол отличается на 1°', 650, 560, { size: 16 });
        return b.json();
      },
    },

    /* ---------------- Доска Гальтона ---------------- */
    {
      id: 'galton',
      title: 'Доска Гальтона',
      summary: 'Шарики падают сквозь ряды штырей и складываются в колокол нормального распределения.',
      build() {
        const b = PL.kit.builder('Доска Гальтона', 'Каждый шарик на каждом штыре отклоняется влево или вправо. В сумме получается нормальное распределение — «колокол».');
        b.ramp(330, 60, 584, 250, { h: 14, color: '#7d8da1' });
        b.ramp(616, 250, 870, 60, { h: 14, color: '#7d8da1' });
        const dx = 38;
        for (let row = 0; row < 9; row++) {
          const y = 300 + row * 34;
          const count = 13 + (row % 2);
          for (let i = 0; i < count; i++) {
            const x = 600 + (i - (count - 1) / 2) * dx;
            b.add('ball', x, y, { r: 5, isStatic: true, color: '#cfd8e3' });
          }
        }
        for (let i = 0; i <= 14; i++) {
          const x = 600 + (i - 7) * dx;
          b.box('platform', x - 2, 640, x + 2, 800, { color: '#7d8da1' });
        }
        b.box('platform', 300, 800, 900, 820, { color: '#56657a' });
        b.box('platform', 320, 260, 334, 800, { color: '#56657a' });
        b.box('platform', 866, 260, 880, 800, { color: '#56657a' });
        const colors = ['#f2b134', '#e0533f', '#3fa7d6'];
        let n = 0;
        for (let row = 0; row < 7; row++) {
          for (let i = 0; i < 10; i++) {
            const x = 600 + (i - 4.5) * 15 + (row % 2) * 6;
            b.add('ball', x, 60 + row * 15 + Math.abs(i - 4.5) * 4, { r: 6, mass: 0.1, friction: 0.05, restitution: 0.3, color: colors[n++ % 3] });
          }
        }
        return b.json();
      },
    },

    /* ---------------- Фрикционная передача ---------------- */
    {
      id: 'gears',
      title: 'Фрикционная передача',
      summary: 'Мотор вращает большое колесо, оно трением вращает меньшие — меняется скорость.',
      build() {
        const b = PL.kit.builder('Фрикционная передача', 'Колёса на осях прижаты друг к другу. Ведущее колесо крутит мотор, остальные вращаются трением, в обратную сторону. Чем меньше колесо, тем выше обороты: в идеале они растут во столько раз, во сколько уменьшается радиус. Выберите колесо в симуляции и сравните об/мин — из‑за проскальзывания реальные обороты ниже идеальных, особенно у малого колеса.');
        const w1 = b.add('wheel', 450, 380, { r: 90, mass: 6, friction: 1, color: '#3a4350', name: 'Ведущее' });
        b.motor(w1, null, { x: 450, y: 380 }, 30, 80);
        const w2 = b.add('wheel', 450 + 90 + 45 - 3, 380, { r: 45, mass: 1, friction: 1, color: '#3fa7d6', name: 'Ведомое' });
        b.hinge(w2, null, { x: w2.x, y: 380 });
        const w3 = b.add('wheel', w2.x + 45 + 22 - 3, 380, { r: 22, mass: 0.3, friction: 1, color: '#e0533f', name: 'Малое' });
        b.hinge(w3, null, { x: w3.x, y: 380 });
        b.label('30 об/мин', 450, 260, { size: 16, color: '#ff9f6b' });
        b.label('в идеале 60 об/мин', w2.x, 305, { size: 14 });
        b.label('в идеале 120 об/мин', w3.x + 30, 340, { size: 14 });
        return b.json();
      },
    },
  ];

  PL.presets = {
    list: EXAMPLES,
    get: (id) => EXAMPLES.find((e) => e.id === id) || null,
  };
})();
