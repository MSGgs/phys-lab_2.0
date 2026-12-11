/*
 * kit.js — короткий «язык» для описания сцен в коде.
 * Пресеты и испытания строятся этими функциями, поэтому координаты
 * точек крепления (la/lb) вычисляются автоматически.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;

  function builder(name, description) {
    const scene = new PL.Scene({ name, description: description || '' });

    const b = {
      scene,
      add(type, x, y, props) {
        return scene.addPart(C.makePart(type, x, y, props));
      },
      /** Земля: верхняя кромка на уровне top */
      ground(top = 600, x1 = -500, x2 = 1900, props) {
        return b.add('platform', (x1 + x2) / 2, top + 40, Object.assign({ w: x2 - x1, h: 80, color: '#56657a', name: 'Земля' }, props));
      },
      /** Прямоугольник по краям: left, top, right, bottom */
      box(type, x1, y1, x2, y2, props) {
        return b.add(type, (x1 + x2) / 2, (y1 + y2) / 2, Object.assign({ w: x2 - x1, h: y2 - y1 }, props));
      },
      /** Наклонная платформа/балка, верхняя кромка проходит через (x1,y1)–(x2,y2) */
      ramp(x1, y1, x2, y2, props, type = 'platform') {
        const h = (props && props.h) || 16;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const len = Math.hypot(x2 - x1, y2 - y1);
        const n = U.rot({ x: 0, y: h / 2 }, ang); // сдвиг от верхней кромки к центру
        return b.add(type, (x1 + x2) / 2 + n.x, (y1 + y2) / 2 + n.y, Object.assign({ w: len, h, angle: ang }, props));
      },
      /** Клин по габаритам: левый край, нижний край, ширина, высота */
      wedge(left, bottom, w, h, props) {
        const flip = !!(props && props.flip);
        const cx = left + w / 2 + (flip ? -w / 6 : w / 6);
        const cy = bottom - h / 2 + h / 6;
        return b.add('wedge', cx, cy, Object.assign({ w, h }, props));
      },
      label(text, x, y, props) {
        return b.add('label', x, y, Object.assign({ text }, props));
      },
      hinge(A, B, pt, props) {
        const j = C.makeJoint(props && props.motor && props.motor.enabled ? 'motor' : 'hinge', props);
        j.a = A.id;
        j.b = B ? B.id : null;
        j.la = U.toLocal(A, pt);
        j.lb = B ? U.toLocal(B, pt) : { x: pt.x, y: pt.y };
        return scene.addJoint(j);
      },
      motor(A, B, pt, rpm, power, props) {
        return b.hinge(A, B, pt, Object.assign({ motor: { enabled: true, rpm, power } }, props));
      },
      weld(A, B, pt, props) {
        const j = C.makeJoint('weld', props);
        j.a = A.id;
        j.b = B ? B.id : null;
        j.la = U.toLocal(A, pt);
        j.lb = B ? U.toLocal(B, pt) : { x: pt.x, y: pt.y };
        return scene.addJoint(j);
      },
      _link(type, A, pa, B, pb, props) {
        const j = C.makeJoint(type, props);
        j.a = A.id;
        j.b = B ? B.id : null;
        j.la = U.toLocal(A, pa);
        j.lb = B ? U.toLocal(B, pb) : { x: pb.x, y: pb.y };
        if (!props || props.length === undefined) j.length = U.round(U.dist(pa, pb), 2);
        j.autoLength = !props || props.length === undefined;
        return scene.addJoint(j);
      },
      spring(A, pa, B, pb, props) {
        return b._link('spring', A, pa, B, pb, props);
      },
      rope(A, pa, B, pb, props) {
        return b._link('rope', A, pa, B, pb, props);
      },
      /** Пометить всё, что уже создано, как окружение испытания (нельзя менять) */
      lockAll() {
        scene.parts.forEach((p) => (p.locked = true));
        scene.joints.forEach((j) => (j.locked = true));
        return b;
      },
      json() {
        return scene.toJSON();
      },
    };
    return b;
  }

  PL.kit = { builder };
})();
