/*
 * matter-patches.js — расширения физического движка Matter.js 0.20.
 *
 * 1. Попарное исключение столкновений: детали, соединённые шарниром или сваркой,
 *    не сталкиваются друг с другом (иначе ось колеса «расталкивала» бы корпус).
 * 2. Верёвка — одностороннее ограничение: тянет, когда натянута, и не мешает, когда провисла.
 * 3. Учёт импульса, переданного через каждое соединение (для измерения нагрузки в ньютонах).
 * 4. Порог «покоя» контакта снижен с 2 до 0,4 px/шаг: по умолчанию Matter считает
 *    неупругими все удары медленнее ~1,2 м/с, и медленный шар не передаёт удар соседу.
 */
(function () {
  'use strict';
  const M = window.Matter;
  if (!M || M.__physLabPatched) return;
  const { Detector, Constraint, Vector } = M;

  /** Мировая точка крепления ограничения с учётом поворота тела */
  function anchor(c, which) {
    const b = which === 'A' ? c.bodyA : c.bodyB;
    const point = which === 'A' ? c.pointA : c.pointB;
    if (!b) return point;
    const ref = which === 'A' ? c.angleA : c.angleB;
    const p = !b.isStatic && b.angle !== ref ? Vector.rotate(point, b.angle - ref) : point;
    return { x: b.position.x + p.x, y: b.position.y + p.y };
  }

  // 1) filter.plEx — множество id тел, с которыми данное тело не сталкивается
  const baseCanCollide = Detector.canCollide;
  Detector.canCollide = function (fa, fb) {
    if (fa.plEx && fb.plId !== undefined && fa.plEx.has(fb.plId)) return false;
    return baseCanCollide(fa, fb);
  };

  // 2) и 3) верёвки и учёт нагрузки
  const baseSolve = Constraint.solve;
  Constraint.solve = function (c, timeScale) {
    if (c.plRope || c.plTrack) {
      const pa = anchor(c, 'A');
      const pb = anchor(c, 'B');
      const dx = pa.x - pb.x;
      const dy = pa.y - pb.y;
      const len = Math.max(Math.sqrt(dx * dx + dy * dy), 1e-6);
      if (c.plRope && len <= c.length) return; // верёвка провисла — не действует
      if (c.plTrack) {
        const rigid = c.stiffness >= 1 || c.length === 0;
        const k = rigid ? c.stiffness * timeScale : c.stiffness * timeScale * timeScale;
        const f = ((len - c.length) / len) * k;
        c.plImp.x += dx * f;
        c.plImp.y += dy * f;
      }
    }
    return baseSolve(c, timeScale);
  };

  // 4) упругие удары на малых скоростях
  M.Resolver._restingThresh = 0.4;

  M.__physLabPatched = true;
  M.physLabAnchor = anchor;
})();
