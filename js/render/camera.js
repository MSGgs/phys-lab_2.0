/*
 * camera.js — камера холста: панорамирование и масштаб.
 * (x, y) — мировая точка в центре экрана, zoom — пикселей экрана на 1 px мира.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;

  class Camera {
    constructor() {
      this.x = 650;
      this.y = 380;
      this.zoom = 1;
      this.w = 800; // размер области просмотра в CSS-пикселях
      this.h = 600;
    }
    toScreen(p) {
      return { x: (p.x - this.x) * this.zoom + this.w / 2, y: (p.y - this.y) * this.zoom + this.h / 2 };
    }
    toWorld(s) {
      return { x: (s.x - this.w / 2) / this.zoom + this.x, y: (s.y - this.h / 2) / this.zoom + this.y };
    }
    zoomAt(screenPt, factor) {
      const before = this.toWorld(screenPt);
      this.zoom = U.clamp(this.zoom * factor, 0.12, 5);
      const after = this.toWorld(screenPt);
      this.x += before.x - after.x;
      this.y += before.y - after.y;
    }
    panBy(dx, dy) {
      this.x -= dx / this.zoom;
      this.y -= dy / this.zoom;
    }
    /** Вписать прямоугольник мира в экран */
    fit(b, padding = 60) {
      const bw = Math.max(b.maxX - b.minX, 50);
      const bh = Math.max(b.maxY - b.minY, 50);
      this.zoom = U.clamp(Math.min((this.w - padding * 2) / bw, (this.h - padding * 2) / bh), 0.12, 2.5);
      this.x = (b.minX + b.maxX) / 2;
      this.y = (b.minY + b.maxY) / 2;
    }
    /** Видимая область мира */
    viewRect() {
      const a = this.toWorld({ x: 0, y: 0 });
      const b = this.toWorld({ x: this.w, y: this.h });
      return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
    }
    apply(ctx, dpr) {
      const z = this.zoom * dpr;
      ctx.setTransform(z, 0, 0, z, dpr * (this.w / 2 - this.x * this.zoom), dpr * (this.h / 2 - this.y * this.zoom));
    }
    toJSON() {
      return { x: U.round(this.x, 1), y: U.round(this.y, 1), zoom: U.round(this.zoom, 3) };
    }
  }

  PL.Camera = Camera;
})();
