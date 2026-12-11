/*
 * renderer.js — отрисовка на Canvas.
 *
 * Рендерер ничего не знает о режимах: он получает «вид» (view) —
 * сцену, функцию poseOf(part) и подсветки. В конструкторе позы берутся
 * из данных сцены, в симуляции — из тел Matter. Так отображение всегда
 * синхронизировано с тем, что реально считает физика.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;

  const COL = {
    bg: '#123b64',
    gridMinor: 'rgba(170, 210, 255, 0.07)',
    gridMajor: 'rgba(170, 210, 255, 0.16)',
    select: '#ffd84a',
    hover: 'rgba(255,255,255,0.65)',
    hinge: '#f6f8fb',
    ink: '#0b2340',
    motor: '#ff7a3d',
    weld: '#ffd84a',
    spring: '#9fe3ff',
    rope: '#e8c890',
  };

  /** Осветлить/затемнить цвет #rrggbb на k (-1..1) */
  function shade(hex, k) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    let r = (n >> 16) & 255;
    let g = (n >> 8) & 255;
    let b = n & 255;
    const t = k < 0 ? 0 : 255;
    const p = Math.abs(k);
    r = Math.round((t - r) * p + r);
    g = Math.round((t - g) * p + g);
    b = Math.round((t - b) * p + b);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function loadColor(ratio) {
    const r = U.clamp(ratio, 0, 1);
    const hue = 130 - 130 * r; // зелёный → жёлтый → красный
    return 'hsl(' + hue + ', 85%, 55%)';
  }

  /** Позиция ручки поворота для выбранной детали */
  function rotateHandlePos(part, pose, zoom) {
    const def = C.PARTS[part.type];
    const half = def.shape === 'circle' ? part.r : def.shape === 'text' ? part.size / 2 : Math.max(part.h, 10) / 2;
    return U.toWorld(pose, { x: 0, y: -(half + 30 / zoom) });
  }

  class Renderer {
    constructor(canvas, camera) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.camera = camera;
      this.dpr = 1;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.max(1, Math.round(rect.width * this.dpr));
      this.canvas.height = Math.max(1, Math.round(rect.height * this.dpr));
      this.camera.w = rect.width;
      this.camera.h = rect.height;
    }

    /* ================= Основной кадр ================= */

    render(view) {
      const ctx = this.ctx;
      const cam = this.camera;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = COL.bg;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      cam.apply(ctx, this.dpr);
      const z = cam.zoom;
      if (view.settings.showGrid) this.drawGrid(ctx, cam.viewRect(), z);

      const scene = view.scene;
      const poses = new Map();
      for (const p of scene.parts) {
        const pose = view.poseOf(p);
        if (pose) poses.set(p.id, pose);
      }

      // траектории — под деталями
      if (view.sim) this.drawTrails(ctx, view.sim, z);

      // зоны-цели снизу, затем тела, надписи сверху
      for (const p of scene.parts) {
        if (p.type !== 'goal' || !poses.has(p.id)) continue;
        this.drawPart(ctx, p, poses.get(p.id), z, { active: view.goalsActive && view.goalsActive.has(p.id), mode: view.mode });
      }
      for (const p of scene.parts) {
        if (p.type === 'goal' || p.type === 'label' || !poses.has(p.id)) continue;
        this.drawPart(ctx, p, poses.get(p.id), z, { mode: view.mode, time: view.time });
      }

      // соединения
      for (const j of scene.joints) {
        const pts = this.jointPoints(view, j, poses);
        if (!pts) continue;
        const rec = view.sim ? view.sim.jointRecord(j.id) : null;
        this.drawJoint(ctx, j, pts, z, {
          load: rec && view.settings.showLoads ? rec.load : null,
          selected: view.selection.joints.has(j.id),
          hover: view.hover && view.hover.jointId === j.id,
          angle: pts.angleA,
        });
      }

      for (const p of scene.parts) {
        if (p.type !== 'label' || !poses.has(p.id)) continue;
        this.drawPart(ctx, p, poses.get(p.id), z, { mode: view.mode });
      }

      // начальные скорости в конструкторе
      if (view.mode === 'edit') {
        for (const p of scene.parts) {
          if ((p.vx || p.vy) && poses.has(p.id)) {
            const pose = poses.get(p.id);
            this.arrow(ctx, pose, { x: pose.x + p.vx * 18, y: pose.y + p.vy * 18 }, z, '#7ef0c8', true);
          }
        }
      }

      // векторы скоростей
      if (view.sim && view.settings.showVelocity) {
        for (const p of scene.parts) {
          const b = view.sim.body(p.id);
          if (!b || b.isStatic) continue;
          const v = view.sim.velocity(p.id);
          if (v.speed < 0.15) continue;
          const pose = poses.get(p.id);
          this.arrow(ctx, pose, { x: pose.x + v.x * 18, y: pose.y + v.y * 18 }, z, '#7ef0c8', false);
        }
      }

      // выделение и наведение
      for (const p of scene.parts) {
        const pose = poses.get(p.id);
        if (!pose) continue;
        if (view.selection.parts.has(p.id)) this.outline(ctx, p, pose, z, COL.select, 2.5);
        else if (view.hover && view.hover.partId === p.id) this.outline(ctx, p, pose, z, COL.hover, 1.5);
      }
      if (view.selection.parts.size === 1 && view.mode === 'edit' && !view.overlay.hideHandle) {
        const p = scene.part([...view.selection.parts][0]);
        const pose = p && poses.get(p.id);
        if (p && pose && !p.locked) {
          const hp = rotateHandlePos(p, pose, z);
          ctx.strokeStyle = COL.select;
          ctx.lineWidth = 1.5 / z;
          ctx.beginPath();
          ctx.moveTo(pose.x, pose.y);
          ctx.lineTo(hp.x, hp.y);
          ctx.stroke();
          ctx.fillStyle = COL.select;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, 6 / z, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = COL.ink;
          ctx.stroke();
        }
      }

      if (view.sim) this.drawEffects(ctx, view.sim, z);
      this.drawOverlay(ctx, view, z, poses);
    }

    drawGrid(ctx, r, z) {
      const minor = 20;
      const major = 100;
      ctx.lineWidth = 1 / z;
      const drawLines = (step, color) => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        const x0 = Math.floor(r.minX / step) * step;
        const y0 = Math.floor(r.minY / step) * step;
        for (let x = x0; x <= r.maxX; x += step) {
          ctx.moveTo(x, r.minY);
          ctx.lineTo(x, r.maxY);
        }
        for (let y = y0; y <= r.maxY; y += step) {
          ctx.moveTo(r.minX, y);
          ctx.lineTo(r.maxX, y);
        }
        ctx.stroke();
      };
      if (z > 0.45) drawLines(minor, COL.gridMinor);
      drawLines(major, COL.gridMajor);
    }

    /* ================= Детали ================= */

    shapePath(ctx, part, pose) {
      const def = C.PARTS[part.type];
      ctx.beginPath();
      if (def.shape === 'circle') {
        ctx.arc(pose.x, pose.y, part.r, 0, Math.PI * 2);
        return;
      }
      const pts = C.localPoly(part).map((p) => U.toWorld(pose, p));
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    }

    drawPart(ctx, part, pose, z, opts) {
      const def = C.PARTS[part.type];
      opts = opts || {};
      if (def.shape === 'text') return this.drawLabel(ctx, part, pose, z, opts);
      if (part.type === 'goal') return this.drawGoal(ctx, part, pose, z, opts);
      const color = part.color || def.color;
      const dark = shade(color, -0.45);
      ctx.save();
      ctx.lineJoin = 'round';
      if (part.ghost) ctx.globalAlpha *= 0.45; // «фон»: без столкновений

      if (def.shape === 'circle') {
        ctx.translate(pose.x, pose.y);
        ctx.rotate(pose.angle);
        const r = part.r;
        if (part.type === 'wheel') {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = shade(color, 0.25);
          ctx.lineWidth = Math.max(1 / z, r * 0.06);
          ctx.setLineDash([r * 0.18, r * 0.12]);
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#aeb8c4';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#5d6875';
          ctx.lineWidth = Math.max(1 / z, r * 0.07);
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            ctx.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
            ctx.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
          }
          ctx.stroke();
          ctx.fillStyle = '#5d6875';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
          g.addColorStop(0, shade(color, 0.45));
          g.addColorStop(1, color);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = dark;
          ctx.lineWidth = 1.5 / z;
          ctx.stroke();
          if (r > 5) {
            ctx.strokeStyle = shade(color, -0.25);
            ctx.lineWidth = Math.max(1 / z, r * 0.08);
            ctx.beginPath();
            ctx.moveTo(r * 0.25, 0);
            ctx.lineTo(r * 0.8, 0);
            ctx.stroke();
          }
        }
        ctx.restore();
        ctx.save();
      } else {
        this.shapePath(ctx, part, pose);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.translate(pose.x, pose.y);
        ctx.rotate(pose.angle);
        this.decorate(ctx, part, color, z);
        ctx.restore();
        this.shapePath(ctx, part, pose);
        ctx.strokeStyle = dark;
        ctx.lineWidth = 1.5 / z;
        ctx.stroke();
      }

      // неподвижные тела — штриховка
      if (part.isStatic) {
        this.shapePath(ctx, part, pose);
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.13)';
        ctx.lineWidth = 2 / z;
        const b = C.bounds(part, pose);
        ctx.beginPath();
        for (let x = b.minX - (b.maxY - b.minY); x < b.maxX; x += 12) {
          ctx.moveTo(x, b.maxY);
          ctx.lineTo(x + (b.maxY - b.minY), b.minY);
        }
        ctx.stroke();
        ctx.restore();
      }
      if (part.locked && opts.mode === 'edit') {
        // у подвижных деталей окружения (груз, шар) замок в углу, чтобы не закрывать надпись
        const b = C.bounds(part, pose);
        const big = (b.maxX - b.minX) * z > 44 && (b.maxY - b.minY) * z > 30;
        if (!part.isStatic && big) this.lockGlyph(ctx, b.maxX, b.minY, z);
        else this.lockGlyph(ctx, pose.x, pose.y, z);
      }
      ctx.restore();
    }

    /** Узор поверх заливки, в локальных координатах детали */
    decorate(ctx, part, color, z) {
      const w = part.w;
      const h = part.h;
      ctx.lineWidth = Math.max(1 / z, 1.2);
      if (part.type === 'block' && w > 24 && h > 24) {
        ctx.strokeStyle = shade(color, -0.22);
        const i = Math.min(w, h) * 0.12;
        ctx.strokeRect(-w / 2 + i, -h / 2 + i, w - 2 * i, h - 2 * i);
        ctx.beginPath();
        ctx.moveTo(-w / 2 + i, h / 2 - i);
        ctx.lineTo(w / 2 - i, -h / 2 + i);
        ctx.stroke();
      } else if (part.type === 'weight') {
        const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
        g.addColorStop(0, shade(color, 0.2));
        g.addColorStop(1, shade(color, -0.25));
        ctx.fillStyle = g;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        const fs = Math.min(h * 0.34, w * 0.26);
        if (fs * z > 6) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.font = '700 ' + fs + 'px "IBM Plex Sans", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(U.fmt(part.mass, part.mass < 10 ? 1 : 0) + ' кг', 0, h * 0.06);
        }
      } else if (part.type === 'beam') {
        ctx.fillStyle = shade(color, -0.4);
        const hr = Math.min(h * 0.22, 5);
        for (const x of [-w / 2 + h * 0.6, w / 2 - h * 0.6]) {
          ctx.beginPath();
          ctx.arc(x, 0, hr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = shade(color, 0.25);
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2 + 2);
        ctx.lineTo(w / 2, -h / 2 + 2);
        ctx.stroke();
      } else if (part.type === 'platform' || part.type === 'wedge') {
        ctx.strokeStyle = shade(color, 0.2);
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2 + 1.5);
        ctx.lineTo(w / 2, -h / 2 + 1.5);
        ctx.stroke();
      }
    }

    drawGoal(ctx, part, pose, z, opts) {
      ctx.save();
      this.shapePath(ctx, part, pose);
      ctx.fillStyle = opts.active ? 'rgba(61, 220, 132, 0.42)' : 'rgba(61, 220, 132, 0.14)';
      if (opts.active) {
        ctx.shadowColor = '#3ddc84';
        ctx.shadowBlur = 24;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.setLineDash([8 / z, 6 / z]);
      ctx.strokeStyle = '#3ddc84';
      ctx.lineWidth = 2 / z;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      const r = Math.min(part.w, part.h) * 0.22;
      ctx.strokeStyle = 'rgba(61, 220, 132, 0.9)';
      ctx.lineWidth = 2 / z;
      for (const k of [1, 0.55]) {
        ctx.beginPath();
        ctx.arc(0, 0, r * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#3ddc84';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawLabel(ctx, part, pose, z) {
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.font = '600 ' + part.size + 'px "IBM Plex Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(5, 20, 40, 0.55)';
      ctx.fillText(part.text, 1.5 / z, 1.5 / z);
      ctx.fillStyle = part.color || '#fff';
      ctx.fillText(part.text, 0, 0);
      ctx.restore();
    }

    lockGlyph(ctx, x, y, z) {
      const s = 7 / z;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 24, 44, 0.75)';
      ctx.beginPath();
      ctx.arc(x, y, s * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd84a';
      ctx.fillStyle = '#ffd84a';
      ctx.lineWidth = 1.4 / z;
      ctx.beginPath();
      ctx.arc(x, y - s * 0.3, s * 0.45, Math.PI, 0);
      ctx.stroke();
      ctx.fillRect(x - s * 0.65, y - s * 0.3, s * 1.3, s * 0.95);
      ctx.restore();
    }

    outline(ctx, part, pose, z, color, width) {
      ctx.save();
      if (part.type === 'label') {
        const b = C.bounds(part, pose);
        ctx.strokeStyle = color;
        ctx.lineWidth = width / z;
        ctx.setLineDash([4 / z, 3 / z]);
        ctx.strokeRect(b.minX - 4, b.minY - 4, b.maxX - b.minX + 8, b.maxY - b.minY + 8);
        ctx.restore();
        return;
      }
      this.shapePath(ctx, part, pose);
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = color;
      ctx.lineWidth = width / z;
      ctx.stroke();
      ctx.restore();
    }

    /* ================= Соединения ================= */

    /** Мировые точки соединения: {a, b, angleA} */
    jointPoints(view, j, poses) {
      if (view.sim) {
        const anchors = view.sim.jointAnchors(j.id);
        if (!anchors) return null;
        const body = view.sim.body(j.a);
        if (anchors.length === 2) {
          const mid = (k) => ({ x: (anchors[0][k].x + anchors[1][k].x) / 2, y: (anchors[0][k].y + anchors[1][k].y) / 2 });
          return { a: mid('a'), b: mid('b'), angleA: body ? body.angle : 0 };
        }
        return { a: anchors[0].a, b: anchors[0].b, angleA: body ? body.angle : 0 };
      }
      const pa = poses.get(j.a);
      if (!pa) return null;
      const a = U.toWorld(pa, j.la);
      let b;
      if (j.b) {
        const pb = poses.get(j.b);
        if (!pb) return null;
        b = U.toWorld(pb, j.lb);
      } else b = { x: j.lb.x, y: j.lb.y };
      return { a, b, angleA: pa.angle };
    }

    drawJoint(ctx, j, pts, z, o) {
      const { a, b } = pts;
      const loadCol = o.load !== null && o.load !== undefined ? loadColor(o.load / (j.strength > 0 ? j.strength : 600)) : null;
      ctx.save();
      ctx.lineCap = 'round';
      if (j.type === 'spring') {
        this.drawSpring(ctx, a, b, z, loadCol || COL.spring);
        this.dot(ctx, a, 3.5 / z, COL.spring);
        if (j.b) this.dot(ctx, b, 3.5 / z, COL.spring);
        else this.groundMark(ctx, b, z);
      } else if (j.type === 'rope') {
        const d = U.dist(a, b);
        ctx.strokeStyle = loadCol || COL.rope;
        ctx.lineWidth = 2.5 / z;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        if (d < j.length - 1) {
          const sag = Math.sqrt(j.length * j.length - d * d) * 0.5;
          ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
        } else ctx.lineTo(b.x, b.y);
        ctx.stroke();
        this.dot(ctx, a, 3.5 / z, COL.rope);
        if (j.b) this.dot(ctx, b, 3.5 / z, COL.rope);
        else this.groundMark(ctx, b, z);
      } else if (j.type === 'weld') {
        const s = 6 / z;
        ctx.translate(a.x, a.y);
        ctx.rotate(pts.angleA || 0);
        ctx.fillStyle = loadCol || COL.weld;
        ctx.strokeStyle = COL.ink;
        ctx.lineWidth = 1.5 / z;
        ctx.fillRect(-s, -s, s * 2, s * 2);
        ctx.strokeRect(-s, -s, s * 2, s * 2);
        ctx.beginPath();
        ctx.moveTo(-s, -s);
        ctx.lineTo(s, s);
        ctx.moveTo(s, -s);
        ctx.lineTo(-s, s);
        ctx.stroke();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.camera.apply(ctx, this.dpr);
      } else {
        // шарнир / мотор
        if (!j.b) this.groundMark(ctx, a, z);
        const motor = j.motor && j.motor.enabled;
        const r = (motor ? 8 : 6) / z;
        ctx.fillStyle = loadCol || (motor ? COL.motor : COL.hinge);
        ctx.strokeStyle = COL.ink;
        ctx.lineWidth = 2 / z;
        ctx.beginPath();
        ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = COL.ink;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 2 / z, 0, Math.PI * 2);
        ctx.fill();
        if (motor) {
          // дуга со стрелкой — направление вращения
          const dir = j.motor.rpm >= 0 ? 1 : -1;
          const rr = r + 5 / z;
          const a0 = (pts.angleA || 0) - Math.PI * 0.75;
          const a1 = a0 + Math.PI * 1.2 * dir;
          ctx.strokeStyle = COL.motor;
          ctx.lineWidth = 2.2 / z;
          ctx.beginPath();
          ctx.arc(a.x, a.y, rr, Math.min(a0, a1), Math.max(a0, a1));
          ctx.stroke();
          const tip = { x: a.x + Math.cos(a1) * rr, y: a.y + Math.sin(a1) * rr };
          const tang = { x: -Math.sin(a1) * dir, y: Math.cos(a1) * dir };
          const nrm = { x: Math.cos(a1), y: Math.sin(a1) };
          const s = 4.5 / z;
          ctx.fillStyle = COL.motor;
          ctx.beginPath();
          ctx.moveTo(tip.x + tang.x * s, tip.y + tang.y * s);
          ctx.lineTo(tip.x - tang.x * s * 0.4 + nrm.x * s, tip.y - tang.y * s * 0.4 + nrm.y * s);
          ctx.lineTo(tip.x - tang.x * s * 0.4 - nrm.x * s, tip.y - tang.y * s * 0.4 - nrm.y * s);
          ctx.fill();
        }
      }
      if (o.selected || o.hover) {
        ctx.strokeStyle = o.selected ? COL.select : COL.hover;
        ctx.lineWidth = 2 / z;
        ctx.setLineDash([4 / z, 3 / z]);
        ctx.beginPath();
        if (j.type === 'spring' || j.type === 'rope') {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        } else ctx.arc(a.x, a.y, 13 / z, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (o.selected && o.load !== null && o.load !== undefined) {
        this.tag(ctx, { x: a.x, y: a.y - 18 / z }, Math.round(o.load) + ' Н', z, loadCol);
      }
      ctx.restore();
    }

    drawSpring(ctx, a, b, z, color) {
      const d = U.dist(a, b);
      if (d < 1) return;
      const n = Math.round(U.clamp(d / 10, 6, 26));
      const amp = 7;
      const ux = (b.x - a.x) / d;
      const uy = (b.y - a.y) / d;
      const nx = -uy;
      const ny = ux;
      const lead = Math.min(10, d * 0.15);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 / z;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + ux * lead, a.y + uy * lead);
      const span = d - lead * 2;
      for (let i = 0; i < n; i++) {
        const t = lead + ((i + 0.5) / n) * span;
        const s = i % 2 ? -1 : 1;
        ctx.lineTo(a.x + ux * t + nx * amp * s, a.y + uy * t + ny * amp * s);
      }
      ctx.lineTo(b.x - ux * lead, b.y - uy * lead);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    groundMark(ctx, p, z) {
      const s = 9 / z;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 24, 44, 0.8)';
      ctx.strokeStyle = '#cfe0f5';
      ctx.lineWidth = 1.5 / z;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - s, p.y + s * 1.3);
      ctx.lineTo(p.x + s, p.y + s * 1.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(p.x + i * s * 0.7, p.y + s * 1.3);
        ctx.lineTo(p.x + i * s * 0.7 - s * 0.5, p.y + s * 1.9);
      }
      ctx.stroke();
      ctx.restore();
    }

    dot(ctx, p, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    arrow(ctx, from, to, z, color, dashed) {
      const d = U.dist(from, to);
      if (d < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2 / z;
      if (dashed) ctx.setLineDash([6 / z, 4 / z]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const ux = (to.x - from.x) / d;
      const uy = (to.y - from.y) / d;
      const s = 9 / z;
      ctx.beginPath();
      ctx.moveTo(to.x + ux * 2 / z, to.y + uy * 2 / z);
      ctx.lineTo(to.x - ux * s - uy * s * 0.55, to.y - uy * s + ux * s * 0.55);
      ctx.lineTo(to.x - ux * s + uy * s * 0.55, to.y - uy * s - ux * s * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    /** Подпись в «таблетке», размер не зависит от масштаба */
    tag(ctx, p, text, z, color) {
      ctx.save();
      const fs = 12 / z;
      ctx.font = '600 ' + fs + 'px "IBM Plex Sans", system-ui, sans-serif';
      const w = ctx.measureText(text).width + 12 / z;
      const h = fs + 8 / z;
      ctx.fillStyle = 'rgba(6, 20, 38, 0.88)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(p.x - w / 2, p.y - h / 2, w, h, 4 / z);
      else ctx.rect(p.x - w / 2, p.y - h / 2, w, h);
      ctx.fill();
      if (color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1 / z;
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, p.x, p.y + 0.5 / z);
      ctx.restore();
    }

    drawTrails(ctx, sim, z) {
      for (const [, pts] of sim.trails) {
        if (pts.length < 2) continue;
        ctx.lineWidth = 2 / z;
        for (let i = 1; i < pts.length; i++) {
          ctx.strokeStyle = 'rgba(255, 216, 74,' + (0.08 + 0.7 * (i / pts.length)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
      }
    }

    drawEffects(ctx, sim, z) {
      for (const e of sim.effects) {
        const t = (sim.time - e.t) / 700;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        if (e.type === 'boom') {
          ctx.strokeStyle = '#ffb347';
          ctx.lineWidth = 4 / z;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r * (0.2 + t * 0.8), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = '#ff5a4f';
          ctx.lineWidth = 3 / z;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const r0 = (6 + t * 10) / z;
            const r1 = (14 + t * 26) / z;
            ctx.moveTo(e.x + Math.cos(a) * r0, e.y + Math.sin(a) * r0);
            ctx.lineTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* ================= Подсказки инструментов ================= */

    drawOverlay(ctx, view, z) {
      const o = view.overlay || {};
      if (o.ghost) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        this.drawPart(ctx, o.ghost, o.ghost, z, { mode: 'edit' });
        ctx.restore();
      }
      if (o.jointPreview) {
        const { from, to } = o.jointPreview;
        ctx.save();
        ctx.strokeStyle = COL.select;
        ctx.lineWidth = 2 / z;
        ctx.setLineDash([6 / z, 5 / z]);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        ctx.restore();
        this.dot(ctx, from, 5 / z, COL.select);
      }
      if (o.cursorMark) {
        ctx.save();
        ctx.strokeStyle = COL.select;
        ctx.lineWidth = 1.5 / z;
        ctx.beginPath();
        ctx.arc(o.cursorMark.x, o.cursorMark.y, 7 / z, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (o.impulse) {
        this.arrow(ctx, o.impulse.from, o.impulse.to, z, '#ff7a3d', false);
        this.tag(ctx, { x: o.impulse.to.x, y: o.impulse.to.y - 18 / z }, o.impulse.label, z, '#ff7a3d');
      }
      if (o.explodeRadius) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 179, 71, 0.8)';
        ctx.setLineDash([6 / z, 5 / z]);
        ctx.lineWidth = 1.5 / z;
        ctx.beginPath();
        ctx.arc(o.explodeRadius.x, o.explodeRadius.y, o.explodeRadius.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (o.tags) for (const t of o.tags) this.tag(ctx, t.p, t.text, z, t.color);
      if (o.box) {
        const b = o.box;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 216, 74, 0.08)';
        ctx.strokeStyle = COL.select;
        ctx.lineWidth = 1 / z;
        ctx.setLineDash([5 / z, 4 / z]);
        ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
        ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
        ctx.restore();
      }
    }

    /* ================= Миниатюры ================= */

    /** Нарисовать сцену целиком в маленький canvas (галерея, сохранения) */
    static thumbnail(canvas, sceneData) {
      const scene = sceneData instanceof PL.Scene ? sceneData : new PL.Scene(sceneData);
      const rect = { w: canvas.width, h: canvas.height };
      const cam = new PL.Camera();
      cam.w = rect.w;
      cam.h = rect.h;
      const b = scene.focusBounds();
      cam.fit(b, 10);
      const r = new Renderer(canvas, cam);
      r.dpr = 1;
      r.render({
        scene,
        poseOf: (p) => p,
        mode: 'thumb',
        selection: { parts: new Set(), joints: new Set() },
        settings: { showGrid: true, showLoads: false },
        overlay: {},
      });
    }

    /** Значок детали для палитры */
    static icon(canvas, type) {
      const def = C.PARTS[type];
      const ctx = canvas.getContext('2d');
      const S = canvas.width;
      ctx.clearRect(0, 0, S, S);
      const cam = new PL.Camera();
      cam.w = S;
      cam.h = S;
      const part = C.makePart(type, 0, 0);
      if (type === 'platform') Object.assign(part, { w: 90, h: 18 });
      if (type === 'beam') Object.assign(part, { w: 100, h: 14, angle: -0.5 });
      if (type === 'wedge') Object.assign(part, { w: 90, h: 60 });
      if (type === 'goal') Object.assign(part, { w: 80, h: 80 });
      if (type === 'label') Object.assign(part, { text: 'Аа', size: 44 });
      const b = C.bounds(part, part);
      cam.fit(b, S * 0.12);
      cam.zoom = Math.min(cam.zoom, 1.4);
      const r = new Renderer(canvas, cam);
      r.dpr = 1;
      cam.apply(ctx, 1);
      r.drawPart(ctx, part, part, cam.zoom, { mode: 'icon' });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return def;
    }
  }

  Renderer.rotateHandlePos = rotateHandlePos;
  Renderer.COL = COL;
  PL.Renderer = Renderer;
})();
