/*
 * ui.js — интерфейс вокруг холста: верхняя панель, палитра, свойства,
 * панель испытания, окна (галерея, файлы, справка), подсказки и уведомления.
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;
  const S = PL.storage;
  const CH = PL.challenges;
  const UN = U.UNITS;

  /* ---------- значки (SVG, 24×24, цвет = currentColor) ---------- */
  const P = (d) => '<path d="' + d + '"/>';
  const ICONS = {
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="none"/>',
    step: '<path d="M5.5 5.5v13l9-6.5z" fill="currentColor" stroke="none"/><rect x="16" y="5.5" width="3" height="13" rx="1" fill="currentColor" stroke="none"/>',
    reset: P('M4.5 12a7.5 7.5 0 1 0 2.2-5.3') + P('M4.5 4.5v4h4'),
    undo: P('M9 14 4.5 9.5 9 5') + P('M4.5 9.5H14a5 5 0 0 1 0 10h-3'),
    redo: P('M15 14l4.5-4.5L15 5') + P('M19.5 9.5H10a5 5 0 0 0 0 10h3'),
    pin: P('M9 3.5h6l-1 6 3 3H7l3-3z') + P('M12 12.5v8'),
    gallery: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    trophy: P('M8 4.5h8v5a4 4 0 0 1-8 0z') + P('M8 6.5H5v1a3 3 0 0 0 3 3M16 6.5h3v1a3 3 0 0 1-3 3') + P('M12 13.5V17M8.5 20h7M10 17h4v3h-4z'),
    folder: P('M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'),
    file: P('M6 3.5h8l4 4v13H6z') + P('M14 3.5v4h4') + P('M12 11v6M9 14h6'),
    help: '<circle cx="12" cy="12" r="8.5"/>' + P('M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6') + '<circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>',
    cursor: P('M6 4l12.5 7.6-5.4 1.3L10.3 18z'),
    hinge: '<circle cx="12" cy="12" r="3"/>' + P('M3.5 17.5 9.6 13.6M14.4 10.4l6.1-3.9M3.5 6.5l6.1 3.9M14.4 13.6l6.1 3.9'),
    motor: '<circle cx="12" cy="12" r="2.6"/>' + P('M19 12a7 7 0 1 1-2.05-4.95') + P('M17.5 3.5v4h-4'),
    weld: '<rect x="3" y="8" width="8" height="8" rx="1"/><rect x="13" y="8" width="8" height="8" rx="1"/>' + P('M10 5.5l4 13M14 5.5l-4 13'),
    spring: P('M12 2.5v3l-5 2 10 3-10 3 10 3-5 2v3'),
    rope: '<circle cx="6.5" cy="4.5" r="1.6"/>' + P('M6.5 6c0 4 7 3 7 7.5S9 17 9 19') + '<rect x="6.5" y="18.5" width="5" height="3" rx="1"/>',
    impulse: '<circle cx="7" cy="12" r="3.5"/>' + P('M12.5 12h8M17.5 9l3 3-3 3'),
    explode: P('M12 3l1.8 5.2L19 6l-2.6 4.8L21 13l-5 .9 1.6 5.1-4.6-2.9L10.5 21l-1-5.3L4 17l3-4.3L3 9l5.2-.3z'),
    zoomIn: '<circle cx="10.5" cy="10.5" r="6"/>' + P('M15 15l5 5M10.5 8v5M8 10.5h5'),
    zoomOut: '<circle cx="10.5" cy="10.5" r="6"/>' + P('M15 15l5 5M8 10.5h5'),
    fit: P('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
    trash: P('M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 10.5v6M14 10.5v6'),
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/>' + P('M15.5 8.5V5.5a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3'),
    close: P('M6 6l12 12M18 6 6 18'),
    star: '<path d="M12 3.5l2.6 5.5 6 .7-4.4 4.1 1.2 5.9L12 16.8l-5.4 2.9 1.2-5.9-4.4-4.1 6-.7z" fill="currentColor" stroke="none"/>',
    download: P('M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14'),
    upload: P('M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14'),
    link: P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2'),
    group: '<rect x="3.5" y="9" width="7" height="7" rx="1"/><rect x="13.5" y="9" width="7" height="7" rx="1"/>' + P('M10.5 12.5h3'),
    rotL: P('M9 4.5 5 8.5l4 4') + P('M5 8.5h8a6 6 0 0 1 0 12h-2'),
    rotR: P('M15 4.5l4 4-4 4') + P('M19 8.5h-8a6 6 0 0 0 0 12h2'),
    exit: P('M14 4.5h4.5v15H14M10 8l-4 4 4 4M6 12h10'),
    check: P('M5 12.5l4.5 4.5L19 7.5'),
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  };
  function icon(name, cls) {
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  /* ---------- маленький помощник для DOM ---------- */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'style') el.style.cssText = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }

  const m = (px) => px / UN.PX_PER_M; // пиксели → метры
  const px = (mm) => mm * UN.PX_PER_M;
  const dateStr = (t) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  class UI {
    constructor(app) {
      this.app = app;
      this.dirty = true;
      this.live = []; // живые показания в панели свойств: [{el, fn}]
      this.lastLive = 0;
      this.pointerInProps = false;
      this.resultDismissed = false;
      this.$ = (id) => document.getElementById(id);
      this.propsEl = this.$('props');
      this.paletteEl = this.$('palette');
      this.challengeEl = this.$('challenge-panel');
      this.buildTopbar();
      this.buildPalette();
      this.buildHud();
      this.propsEl.addEventListener('pointerdown', () => (this.pointerInProps = true));
      window.addEventListener('pointerup', () => (this.pointerInProps = false));
      // кнопки не должны держать фокус, иначе пробел нажмёт их ещё раз
      document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.topbar button, .palette button, .hud button');
        if (b && e.detail > 0) b.blur();
      });
      this.$('file-input').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) this.app.importFile(f).then((ok) => ok && this.closeModal());
        e.target.value = '';
      });
      this.$('props-toggle').addEventListener('click', () => document.body.classList.toggle('props-open'));
    }

    /* ================= Верхняя панель ================= */

    buildTopbar() {
      const app = this.app;
      const set = (id, ic, fn) => {
        const b = this.$(id);
        if (ic) b.insertAdjacentHTML('afterbegin', icon(ic));
        b.addEventListener('click', fn);
        return b;
      };
      set('btn-play', null, () => app.togglePlay());
      set('btn-step', 'step', () => app.stepOnce());
      set('btn-reset', 'reset', () => app.reset());
      set('btn-undo', 'undo', () => app.undo());
      set('btn-redo', 'redo', () => app.redo());
      set('btn-bake', 'pin', () => app.bake());
      set('btn-gallery', 'gallery', () => this.openGallery('examples'));
      set('btn-challenges', 'trophy', () => this.openGallery('challenges'));
      set('btn-files', 'folder', () => this.openSaves());
      set('btn-new', 'file', () => app.newScene());
      set('btn-help', 'help', () => this.openHelp());
      for (const b of document.querySelectorAll('#speed button')) {
        b.addEventListener('click', () => app.setSpeed(Number(b.dataset.speed)));
      }
    }

    /* ================= Палитра ================= */

    buildPalette() {
      const app = this.app;
      const el = this.paletteEl;
      el.textContent = '';
      this.toolButtons = [];
      const add = (section, btn, tool) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.dragged) {
            delete btn.dataset.dragged;
            return;
          }
          const same = app.tool.kind === tool.kind && app.tool.type === tool.type;
          app.setTool(same && tool.kind !== 'select' ? { kind: 'select' } : tool);
        });
        btn._tool = tool;
        section.appendChild(btn);
        this.toolButtons.push(btn);
      };
      const section = (title) => {
        const grid = h('div', { class: 'pal-grid' });
        el.appendChild(h('div', { class: 'pal-section' }, h('div', { class: 'pal-title', text: title }), grid));
        return grid;
      };

      const tools = section('Инструменты');
      add(tools, this.palButton(icon('cursor'), 'Выбор', 'Выбор и перемещение (V). В симуляции — тянуть тела рукой'), { kind: 'select' });
      add(tools, this.palButton(icon('impulse'), 'Толчок', 'Толчок с силой: потяните от тела. В конструкторе — начальная скорость'), { kind: 'impulse' });
      add(tools, this.palButton(icon('explode'), 'Взрыв', 'Взрыв в точке клика (во время симуляции)'), { kind: 'explode' });

      const parts = section('Детали');
      for (const type of ['block', 'ball', 'platform', 'weight', 'beam', 'wheel', 'wedge', 'goal', 'label']) {
        const cv = h('canvas', { width: 44, height: 44, class: 'pal-canvas' });
        PL.Renderer.icon(cv, type);
        const def = C.PARTS[type];
        const btn = this.palButton(cv, def.label, def.label + ': ' + def.desc + ' Можно перетащить на холст.');
        btn.dataset.part = type;
        this.enableDrag(btn, type);
        add(parts, btn, { kind: 'part', type });
      }

      const joints = section('Соединения');
      for (const type of ['hinge', 'motor', 'weld', 'spring', 'rope']) {
        const def = C.JOINTS[type];
        add(joints, this.palButton(icon(type), def.label, def.label + ': ' + def.desc), { kind: 'joint', type });
      }
    }

    palButton(iconContent, label, title) {
      const b = h('button', { class: 'pal-btn', title, 'aria-label': label, type: 'button' });
      const wrap = h('span', { class: 'pal-ic' });
      if (typeof iconContent === 'string') wrap.innerHTML = iconContent;
      else wrap.appendChild(iconContent);
      b.appendChild(wrap);
      b.appendChild(h('span', { class: 'pal-label', text: label }));
      return b;
    }

    /** Перетаскивание детали из палитры на холст */
    enableDrag(btn, type) {
      const app = this.app;
      let start = null;
      let dragging = false;
      const over = (e) => {
        const r = app.canvas.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
      };
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        start = { x: e.clientX, y: e.clientY };
        dragging = false;
        btn.setPointerCapture(e.pointerId);
      });
      btn.addEventListener('pointermove', (e) => {
        if (!start) return;
        if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
          dragging = true;
          app.setTool({ kind: 'part', type });
        }
        if (dragging) {
          const s = over(e);
          app.editor.mouseInside = !!s;
          if (s) app.editor.mouseWorld = app.camera.toWorld(s);
        }
      });
      const end = (e) => {
        if (!start) return;
        start = null;
        if (!dragging) return;
        btn.dataset.dragged = '1';
        setTimeout(() => delete btn.dataset.dragged, 0);
        const s = e.type === 'pointerup' ? over(e) : null;
        app.editor.mouseInside = false;
        if (s) {
          const w = app.camera.toWorld(s);
          app.addPart(type, app.editor.snap(w.x), app.editor.snap(w.y));
        }
        app.setTool({ kind: 'select' });
      };
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
    }

    refreshTools() {
      const app = this.app;
      const def = app.challengeDef;
      for (const b of this.toolButtons || []) {
        const t = b._tool;
        b.classList.toggle('active', t.kind === app.tool.kind && t.type === app.tool.type);
        let blocked = false;
        if (def && t.kind === 'part') blocked = t.type === 'goal' || (def.allowed && t.type !== 'label' && !def.allowed.includes(t.type));
        b.classList.toggle('blocked', blocked);
      }
    }

    /* ================= HUD на холсте ================= */

    buildHud() {
      const app = this.app;
      const z = this.$('zoom');
      const btn = (ic, title, fn) => h('button', { class: 'hud-btn', title, 'aria-label': title, html: icon(ic), onclick: fn, type: 'button' });
      z.append(
        btn('zoomOut', 'Отдалить', () => app.zoomBy(1 / 1.25)),
        h('span', { id: 'zoom-val', class: 'zoom-val', text: '100%' }),
        btn('zoomIn', 'Приблизить', () => app.zoomBy(1.25)),
        btn('fit', 'Показать всё (F)', () => app.fitView()),
      );
      this.$('btn-grid').addEventListener('click', () => app.setSetting('snap', !app.settings.snap));
    }

    updateZoom() {
      const el = this.$('zoom-val');
      if (el) el.textContent = Math.round(this.app.camera.zoom * 100) + '%';
    }

    setHint(text) {
      const el = this.$('hud-hint');
      el.textContent = text || '';
      el.hidden = !text;
    }

    /* ================= Обновление ================= */

    /** Отметить интерфейс устаревшим (перерисуется в ближайшем кадре) */
    refresh(immediate) {
      this.dirty = true;
      if (immediate) this.renderAll();
    }

    refreshLive() {
      this.dirty = true;
    }

    refreshCanvasOnly() {
      /* холст и так перерисовывается каждый кадр */
    }

    tick(t) {
      if (this.dirty && !this.isTyping() && !this.pointerInProps) this.renderAll();
      if (t - this.lastLive > 120) {
        this.lastLive = t;
        this.updateLive();
      }
    }

    isTyping() {
      const a = document.activeElement;
      if (!a || !this.propsEl.contains(a)) return false;
      return a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && (a.type === 'text' || a.type === 'number'));
    }

    renderAll() {
      this.dirty = false;
      this.renderTopbar();
      this.refreshTools();
      this.renderProps();
      this.renderChallenge();
      this.updateZoom();
      this.updateLive();
    }

    renderTopbar() {
      const app = this.app;
      const play = this.$('btn-play');
      const running = app.mode === 'sim' && !app.paused;
      play.innerHTML = icon(running ? 'pause' : 'play') + '<span>' + (running ? 'Пауза' : app.mode === 'sim' ? 'Дальше' : 'Пуск') + '</span>';
      play.title = running ? 'Пауза (пробел)' : 'Запустить симуляцию (пробел)';
      play.classList.toggle('running', running);
      this.$('btn-reset').disabled = app.mode !== 'sim';
      this.$('btn-undo').disabled = !app.history.canUndo && !app.pendingEdit;
      this.$('btn-redo').disabled = !app.history.canRedo;
      this.$('btn-bake').disabled = app.mode !== 'sim' || !!app.challengeDef;
      for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('active', Number(b.dataset.speed) === app.speed);
      this.$('scene-name').textContent = app.scene.name;
      document.body.classList.toggle('is-sim', app.mode === 'sim');
      const mode = this.$('hud-mode');
      mode.textContent = app.mode === 'edit' ? 'Конструктор' : app.paused ? 'Пауза' : 'Симуляция';
      mode.className = 'badge ' + (app.mode === 'edit' ? 'edit' : app.paused ? 'paused' : 'sim');
      const grid = this.$('btn-grid');
      grid.classList.toggle('active', !!app.settings.snap);
      grid.textContent = app.settings.snap ? 'Сетка: вкл' : 'Сетка: выкл';
    }

    updateLive() {
      const app = this.app;
      const t = this.$('hud-time');
      if (app.sim) {
        t.textContent = 't = ' + U.fmt(app.sim.time / 1000, 2) + ' с' + (app.speed !== 1 ? '  ·  ×' + U.fmt(app.speed, app.speed < 1 ? 2 : 0) : '');
        t.hidden = false;
      } else t.hidden = true;
      for (const l of this.live) {
        const v = l.fn();
        if (l.el.textContent !== v) l.el.textContent = v;
      }
      if (this.challengeLive) this.challengeLive();
    }

    /* ================= Панель свойств ================= */

    renderProps() {
      const app = this.app;
      const el = this.propsEl;
      const scroll = el.scrollTop;
      el.textContent = '';
      this.live = [];
      const scene = app.viewScene();
      const parts = [...app.selection.parts].map((id) => scene.part(id)).filter(Boolean);
      const joints = [...app.selection.joints].map((id) => scene.joint(id)).filter(Boolean);
      if (parts.length === 1 && !joints.length) this.partPanel(parts[0]);
      else if (joints.length === 1 && !parts.length) this.jointPanel(joints[0]);
      else if (parts.length + joints.length > 1) this.multiPanel(parts, joints);
      else this.worldPanel();
      el.scrollTop = scroll;
    }

    /* ---------- элементы формы ---------- */

    section(title, ...children) {
      const s = h('section', { class: 'p-sec' }, title ? h('h3', { text: title }) : null, ...children);
      this.propsEl.appendChild(s);
      return s;
    }

    row(label, control, unit) {
      if (control && control.tagName === 'INPUT' && !control.getAttribute('aria-label')) control.setAttribute('aria-label', label);
      return h('div', { class: 'p-row' }, h('span', { class: 'p-label', text: label }), control, unit ? h('span', { class: 'p-unit', text: unit }) : null);
    }

    readout(label, fn, cls) {
      const v = h('span', { class: 'p-val ' + (cls || ''), text: fn() });
      this.live.push({ el: v, fn });
      return h('div', { class: 'p-row readout' }, h('span', { class: 'p-label', text: label }), v);
    }

    /** Числовое поле. get/set работают в единицах интерфейса */
    number(value, opts, onSet) {
      const inp = h('input', {
        type: 'number',
        class: 'p-num',
        step: opts.step || 'any',
        min: opts.min,
        max: opts.max,
        disabled: opts.disabled,
        inputmode: 'decimal',
      });
      inp.value = String(U.round(value, opts.digits !== undefined ? opts.digits : 2));
      inp.addEventListener('change', () => {
        let v = parseFloat(String(inp.value).replace(',', '.'));
        if (!Number.isFinite(v)) return this.refresh();
        if (opts.min !== undefined) v = Math.max(opts.min, v);
        if (opts.max !== undefined) v = Math.min(opts.max, v);
        onSet(v);
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') inp.blur();
      });
      return inp;
    }

    /** Ползунок + значение. log — логарифмическая шкала */
    slider(value, opts, onSet) {
      const toPos = (v) => (opts.log ? Math.log(v / opts.min) / Math.log(opts.max / opts.min) : (v - opts.min) / (opts.max - opts.min));
      const fromPos = (p) => {
        let v = opts.log ? opts.min * Math.pow(opts.max / opts.min, p) : opts.min + p * (opts.max - opts.min);
        if (opts.step) v = Math.round(v / opts.step) * opts.step;
        return U.round(v, opts.digits !== undefined ? opts.digits : 3);
      };
      const rng = h('input', { type: 'range', min: 0, max: 1000, step: 1, disabled: opts.disabled, class: 'p-range', 'aria-label': opts.label || '' });
      rng.value = String(Math.round(U.clamp(toPos(value), 0, 1) * 1000));
      const show = (v) => (opts.format ? opts.format(v) : U.fmt(v, opts.digits !== undefined ? opts.digits : 2));
      const val = h('span', { class: 'p-val', text: show(value) });
      rng.addEventListener('input', () => {
        const v = fromPos(rng.value / 1000);
        val.textContent = show(v);
        onSet(v, 'live');
      });
      rng.addEventListener('change', () => onSet(fromPos(rng.value / 1000), 'commit'));
      return h('div', { class: 'p-slider' }, rng, val);
    }

    check(label, value, disabled, onSet, title) {
      const inp = h('input', { type: 'checkbox', disabled });
      inp.checked = !!value;
      inp.addEventListener('change', () => onSet(inp.checked));
      return h('label', { class: 'p-check' + (disabled ? ' disabled' : ''), title }, inp, h('span', { text: label }));
    }

    seg(options, value, onSet, disabled) {
      const wrap = h('div', { class: 'seg small' });
      for (const o of options) {
        wrap.appendChild(h('button', {
          type: 'button',
          class: o.value === value ? 'active' : '',
          disabled,
          title: o.title,
          html: o.html,
          text: o.html ? undefined : o.label,
          onclick: () => onSet(o.value),
        }));
      }
      return wrap;
    }

    actions(...btns) {
      return h('div', { class: 'p-actions' }, ...btns);
    }

    btn(label, ic, fn, cls, title) {
      return h('button', { type: 'button', class: 'btn ' + (cls || ''), title: title || label, onclick: fn, html: (ic ? icon(ic) : '') + '<span>' + U.escapeHtml(label) + '</span>' });
    }

    header(title, sub, iconEl) {
      const hd = h('div', { class: 'p-head' }, iconEl || null, h('div', null, h('div', { class: 'p-title', text: title }), sub ? h('div', { class: 'p-sub', text: sub }) : null));
      this.propsEl.appendChild(hd);
    }

    /* ---------- деталь ---------- */

    partPanel(part) {
      const app = this.app;
      const def = C.PARTS[part.type];
      const sim = app.mode === 'sim';
      const inDesign = !!app.scene.part(part.id);
      const body = sim ? app.sim.body(part.id) : null;
      const dynamic = sim ? body && !body.isStatic : !part.isStatic && C.isBody(part);
      const ro = !!part.locked || (sim && !!app.challengeDef);
      const set = (props, phase) => app.editPart(part.id, props, phase);
      const cv = h('canvas', { width: 40, height: 40, class: 'p-icon' });
      PL.Renderer.icon(cv, part.type);
      this.header(part.name || def.label, part.name ? def.label : def.desc, cv);

      if (part.locked) this.section(null, h('p', { class: 'p-note', text: 'Деталь окружения испытания — её нельзя изменить или удалить.' }));
      else if (sim && !inDesign) this.section(null, h('p', { class: 'p-note', text: 'Деталь добавлена во время симуляции. После «Сброса» она исчезнет.' }));
      if (sim && app.challengeDef && !part.locked) this.section(null, h('p', { class: 'p-note', text: 'Во время испытания свойства менять нельзя.' }));

      // измерения (вариант C)
      if (sim && body) {
        const v = () => app.sim.velocity(part.id);
        const items = [
          this.readout('Скорость', () => U.fmt(v().speed, 2) + ' м/с', 'big'),
          this.readout('', () => U.fmt(v().speed * 3.6, 1) + ' км/ч'),
          this.readout('vx / vy', () => U.fmt(v().x, 2) + ' / ' + U.fmt(-v().y, 2) + ' м/с'),
          this.readout('Вращение', () => U.fmt(v().rpm, 0) + ' об/мин'),
          this.readout('Кин. энергия', () => U.fmt(0.5 * (part.mass || 0) * v().speed * v().speed, 1) + ' Дж'),
          this.readout('Положение', () => {
            const b = app.sim.body(part.id);
            return b ? U.fmt(m(b.position.x), 2) + '; ' + U.fmt(m(b.position.y), 2) + ' м' : '—';
          }),
        ];
        if (body.isStatic) items.splice(0, 5, this.readout('Состояние', () => 'неподвижна'));
        this.section('Измерения', ...items);
      }

      // толчок с заданной силой (вариант A)
      if (dynamic && !part.locked && !(sim && app.challengeDef) && C.isBody(part)) {
        const imp = app.impulse;
        const dv = h('span', { class: 'p-val' });
        const updDv = () => (dv.textContent = 'Δv ≈ ' + U.fmt(imp.J / (part.mass || 1), 2) + ' м/с');
        updDv();
        this.section('Толчок',
          this.row('Импульс', this.slider(imp.J, { min: 0.5, max: 300, log: true, digits: 1, format: (v) => U.fmt(v, 1) + ' Н·с', label: 'Импульс' }, (v) => {
            imp.J = v;
            updDv();
          })),
          this.row('Направление', this.slider(imp.angle, { min: -180, max: 180, step: 5, digits: 0, format: (v) => dirName(v), label: 'Направление' }, (v) => (imp.angle = v))),
          h('div', { class: 'p-row' }, h('span', { class: 'p-label' }), dv),
          this.seg([
            { value: 180, html: '←', title: 'Влево' },
            { value: -135, html: '↖', title: 'Влево-вверх' },
            { value: -90, html: '↑', title: 'Вверх' },
            { value: -45, html: '↗', title: 'Вправо-вверх' },
            { value: 0, html: '→', title: 'Вправо' },
          ], imp.angle, (v) => {
            imp.angle = v;
            this.refresh();
          }),
          this.actions(this.btn('Толкнуть', 'impulse', () => app.pushSelected(part.id), 'primary', sim ? 'Толкнуть деталь' : 'Запустить симуляцию и толкнуть')),
        );
      }

      // надпись
      if (def.shape === 'text') {
        const ta = h('textarea', { rows: 2, class: 'p-text', disabled: ro });
        ta.value = part.text;
        ta.addEventListener('input', () => set({ text: ta.value }, 'live'));
        ta.addEventListener('change', () => set({ text: ta.value }));
        this.section('Текст', ta,
          this.row('Размер', this.slider(part.size, { min: 8, max: 120, step: 1, digits: 0, disabled: ro }, (v, ph) => set({ size: v }, ph))),
          this.colorRow(part, ro, ['#ffffff', '#ffd84a', '#9fe3ff', '#7ef0c8', '#ff9f6b', '#c9d3df']),
          this.partActions(part, ro));
        return;
      }

      // положение
      if (!sim) {
        const posRo = ro;
        this.section('Положение',
          h('div', { class: 'p-pair' },
            this.row('X', this.number(m(part.x), { step: 0.05, disabled: posRo }, (v) => set({ x: px(v) })), 'м'),
            this.row('Y', this.number(m(part.y), { step: 0.05, disabled: posRo }, (v) => set({ y: px(v) })), 'м')),
          def.shape !== 'circle' || part.type === 'wheel' || part.type === 'ball'
            ? this.row('Угол', this.number(U.deg(part.angle || 0), { step: 5, digits: 1, disabled: posRo }, (v) => set({ angle: U.rad(v) })), '°')
            : null);
      }

      // размер
      const sizeRo = ro || !!part.lockSize;
      const sizeRows = [];
      if (def.shape === 'circle') sizeRows.push(this.row('Радиус', this.number(m(part.r), { step: 0.02, min: 0.03, max: 15, disabled: sizeRo }, (v) => set({ r: px(v) })), 'м'));
      else {
        sizeRows.push(h('div', { class: 'p-pair' },
          this.row('Ширина', this.number(m(part.w), { step: 0.05, min: 0.04, max: 60, disabled: sizeRo }, (v) => set({ w: px(v) })), 'м'),
          this.row('Высота', this.number(m(part.h), { step: 0.05, min: 0.04, max: 60, disabled: sizeRo }, (v) => set({ h: px(v) })), 'м')));
      }
      if (def.shape === 'tri') sizeRows.push(this.check('Отразить по горизонтали', part.flip, sizeRo, (v) => set({ flip: v })));
      if (part.lockSize && !part.locked) sizeRows.push(h('p', { class: 'p-note', text: 'В этом испытании размер детали фиксирован.' }));
      this.section('Размер', ...sizeRows);

      if (part.type === 'goal') {
        this.section(null, h('p', { class: 'p-note', text: 'Цель — датчик: подсвечивается, когда в неё попадает центр тела. Сквозь неё всё проходит.' }), this.partActions(part, ro));
        return;
      }

      // физика
      const noStatic = app.challengeDef && app.challengeDef.noStatic;
      this.section('Физика',
        this.row('Масса', this.number(part.mass, { step: 0.1, min: 0.01, max: 100000, digits: 3, disabled: ro || part.isStatic }, (v) => set({ mass: v })), 'кг'),
        this.row('Упругость', this.slider(part.restitution, { min: 0, max: 1, digits: 2, disabled: ro, label: 'Упругость' }, (v, ph) => set({ restitution: v }, ph))),
        this.row('Трение', this.slider(part.friction, { min: 0, max: 1.5, digits: 2, disabled: ro, label: 'Трение' }, (v, ph) => set({ friction: v }, ph))),
        this.row('Сопр. воздуха', this.slider(part.frictionAir, { min: 0, max: 0.1, digits: 3, disabled: ro, label: 'Сопротивление воздуха' }, (v, ph) => set({ frictionAir: v }, ph))),
        h('div', { class: 'p-checks' },
          this.check('Неподвижная', part.isStatic, ro || noStatic, (v) => set({ isStatic: v }), noStatic ? 'В этом испытании нельзя закреплять детали' : 'Закреплена в пространстве, как стена'),
          this.check('Без вращения', part.fixedRotation, ro, (v) => set({ fixedRotation: v }), 'Деталь движется, но не поворачивается (как поршень)'),
          this.check('Фон (без столкновений)', part.ghost, ro, (v) => set({ ghost: v }), 'Тела проходят сквозь неё — для декораций'),
          this.check('Рисовать след', part.trail, false, (v) => set({ trail: v }), 'Траектория движения во время симуляции')));

      // начальная скорость
      if (!sim && !part.isStatic) {
        this.section('Начальная скорость',
          h('div', { class: 'p-pair' },
            this.row('vx', this.number(part.vx || 0, { step: 0.5, min: -200, max: 200, disabled: ro }, (v) => set({ vx: v })), 'м/с'),
            this.row('vy', this.number(-(part.vy || 0), { step: 0.5, min: -200, max: 200, disabled: ro }, (v) => set({ vy: -v })), 'м/с')),
          h('p', { class: 'p-note', text: 'vy > 0 — вверх. Можно задать стрелкой: инструмент «Толчок» в конструкторе.' }));
      }

      this.section('Цвет', this.colorRow(part, ro), this.partActions(part, ro));
    }

    colorRow(part, ro, palette) {
      const wrap = h('div', { class: 'swatches' });
      for (const c of palette || C.COLORS) {
        wrap.appendChild(h('button', {
          type: 'button',
          class: 'swatch' + (String(part.color).toLowerCase() === c ? ' active' : ''),
          style: 'background:' + c,
          title: c,
          'aria-label': 'Цвет ' + c,
          disabled: ro,
          onclick: () => this.app.editPart(part.id, { color: c }),
        }));
      }
      return wrap;
    }

    partActions(part, ro) {
      const app = this.app;
      const group = app.viewScene().connectedGroup(part.id);
      return this.actions(
        group.size > 1 ? this.btn('Весь механизм', 'group', () => app.selectGroup(part.id), '', 'Выделить все связанные детали (двойной клик)') : null,
        !ro ? this.btn(group.size > 1 ? 'Дублировать механизм' : 'Дублировать', 'copy', () => app.duplicateGroup(part.id), '', 'Копия вместе с соединениями (Ctrl+D)') : null,
        !ro && app.mode === 'edit' ? this.btn('', 'rotL', () => app.rotateSelection(-15), 'icon', 'Повернуть на −15° (Q)') : null,
        !ro && app.mode === 'edit' ? this.btn('', 'rotR', () => app.rotateSelection(15), 'icon', 'Повернуть на +15° (E)') : null,
        !ro ? this.btn('Удалить', 'trash', () => app.deleteSelection(), 'danger', 'Удалить (Delete)') : null,
      );
    }

    /* ---------- соединение ---------- */

    jointPanel(j) {
      const app = this.app;
      const sim = app.mode === 'sim';
      const scene = app.viewScene();
      const ro = !!j.locked || (sim && !!app.challengeDef);
      const set = (props, phase) => app.editJoint(j.id, props, phase);
      const nm = (id) => {
        const p = id && scene.part(id);
        return p ? p.name || C.PARTS[p.type].label : 'фон';
      };
      const type = j.type === 'hinge' && j.motor && j.motor.enabled ? 'motor' : j.type;
      const ic = h('span', { class: 'p-icon svg', html: icon(type) });
      this.header(C.jointLabel(j), nm(j.a) + ' — ' + nm(j.b), ic);
      if (j.locked) this.section(null, h('p', { class: 'p-note', text: 'Соединение окружения испытания — изменить нельзя.' }));

      if (sim) {
        const rec = () => app.sim.jointRecord(j.id);
        this.section('Нагрузка',
          this.readout('Сейчас', () => {
            const r = rec();
            return !r ? '—' : r.broken ? 'разрушено' : U.fmt(r.load, 0) + ' Н';
          }, 'big'),
          this.readout('Максимум', () => (rec() ? U.fmt(rec().peak, 0) + ' Н' : '—')),
          this.readout('Это вес', () => (rec() ? U.fmt(rec().load / 9.8, 1) + ' кг' : '—')));
      }

      if (j.type === 'hinge') {
        const mo = j.motor || { enabled: false, rpm: 60, power: 60 };
        const setM = (props, phase) => set({ motor: Object.assign({}, mo, props) }, phase);
        const rows = [this.check('Мотор включён', mo.enabled, ro, (v) => setM({ enabled: v }), 'Шарнир с двигателем вращает первую деталь относительно второй')];
        if (mo.enabled) {
          rows.push(
            h('div', { class: 'p-row' }, this.seg([
              { value: -1, html: icon('rotL') + '<span>Против часовой</span>', title: 'Вращать против часовой стрелки' },
              { value: 1, html: icon('rotR') + '<span>По часовой</span>', title: 'Вращать по часовой стрелке' },
            ], mo.rpm < 0 ? -1 : 1, (v) => setM({ rpm: Math.abs(mo.rpm) * v }), ro)),
            this.row('Скорость', this.slider(Math.abs(mo.rpm), { min: 0, max: 300, step: 1, digits: 0, disabled: ro, format: (v) => U.fmt(v, 0) + ' об/мин', label: 'Скорость мотора' }, (v, ph) => setM({ rpm: v * (mo.rpm < 0 ? -1 : 1) }, ph))),
            this.row('Мощность', this.slider(mo.power, { min: 0, max: 100, step: 1, digits: 0, disabled: ro, format: (v) => U.fmt(v, 0) + ' %', label: 'Мощность мотора' }, (v, ph) => setM({ power: v }, ph))),
          );
          if (sim) {
            const other = j.b ? app.sim.body(j.b) : null;
            rows.push(this.readout('Факт. обороты', () => {
              const a = app.sim.velocity(j.a).rpm;
              const b = other ? app.sim.velocity(j.b).rpm : 0;
              return U.fmt(a - b, 0) + ' об/мин';
            }));
          }
        }
        this.section('Мотор', ...rows);
      }

      if (j.type === 'spring') {
        this.section('Пружина',
          this.row('Жёсткость', this.slider(j.stiffness, { min: 0.001, max: 0.5, log: true, digits: 4, disabled: ro, label: 'Жёсткость' }, (v, ph) => set({ stiffness: v }, ph))),
          this.row('Затухание', this.slider(j.damping, { min: 0, max: 0.3, digits: 3, disabled: ro, label: 'Затухание' }, (v, ph) => set({ damping: v }, ph))),
          this.row('Длина покоя', this.number(m(j.length), { step: 0.05, min: 0.01, max: 200, disabled: ro }, (v) => set({ length: px(v), autoLength: false })), 'м'),
          this.check('Длина = расстоянию при перемещении', j.autoLength, ro, (v) => set({ autoLength: v })));
      }
      if (j.type === 'rope') {
        this.section('Верёвка',
          this.row('Длина', this.number(m(j.length), { step: 0.05, min: 0.01, max: 200, disabled: ro }, (v) => set({ length: px(v), autoLength: false })), 'м'),
          this.check('Длина = расстоянию при перемещении', j.autoLength, ro, (v) => set({ autoLength: v })),
          h('p', { class: 'p-note', text: 'Верёвка только тянет: если концы сблизились, она провисает.' }));
      }

      this.section('Прочность',
        this.row('Предел', this.number(j.strength, { step: 50, min: 0, max: 1e7, digits: 0, disabled: ro }, (v) => set({ strength: v })), 'Н'),
        h('p', { class: 'p-note', text: '0 — неразрушимое. Если нагрузка превысит предел, соединение сломается.' }),
        j.b ? this.check('Детали сталкиваются друг с другом', j.collide, ro, (v) => set({ collide: v })) : null,
        !ro ? this.actions(this.btn('Удалить', 'trash', () => app.deleteSelection(), 'danger')) : null);
    }

    /* ---------- несколько объектов ---------- */

    multiPanel(parts, joints) {
      const app = this.app;
      const mass = parts.reduce((s, p) => s + (C.isBody(p) && !p.isStatic ? p.mass || 0 : 0), 0);
      this.header('Выбрано: ' + (parts.length + joints.length), 'деталей ' + parts.length + ', соединений ' + joints.length);
      const rows = [this.readout('Масса подвижных', () => U.fmt(mass, 2) + ' кг')];
      if (app.mode === 'sim') {
        rows.push(this.readout('Средняя скорость', () => {
          const vs = parts.map((p) => app.sim.velocity(p.id).speed);
          return U.fmt(vs.reduce((s, v) => s + v, 0) / Math.max(1, vs.length), 2) + ' м/с';
        }));
      }
      const editable = parts.some((p) => !p.locked) || joints.some((j) => !j.locked);
      this.section('Группа', ...rows,
        h('p', { class: 'p-note', text: 'Дублирование копирует детали вместе со всеми соединениями между ними.' }),
        editable ? this.actions(
          this.btn('Дублировать', 'copy', () => app.duplicate(), '', 'Ctrl+D'),
          app.mode === 'edit' ? this.btn('', 'rotL', () => app.rotateSelection(-15), 'icon', 'Повернуть на −15° (Q)') : null,
          app.mode === 'edit' ? this.btn('', 'rotR', () => app.rotateSelection(15), 'icon', 'Повернуть на +15° (E)') : null,
          this.btn('Удалить', 'trash', () => app.deleteSelection(), 'danger'),
        ) : null);
    }

    /* ---------- мир (ничего не выбрано) ---------- */

    worldPanel() {
      const app = this.app;
      const sc = app.scene;
      this.header('Конструкция', app.challengeDef ? 'Испытание' : 'Ничего не выбрано');
      const name = h('input', { type: 'text', class: 'p-textin', maxlength: 80 });
      name.value = sc.name;
      name.addEventListener('change', () => app.editWorld({ name: name.value.trim() }));
      const desc = h('textarea', { rows: 3, class: 'p-text', placeholder: 'Описание: как работает механизм' });
      desc.value = sc.description;
      desc.addEventListener('change', () => app.editWorld({ description: desc.value }));
      this.section('Описание', this.row('Название', name), desc);

      const g = sc.world.gravity;
      this.section('Мир',
        this.row('Гравитация', this.slider(g, { min: 0, max: 25, digits: 2, format: (v) => U.fmt(v, 1) + ' м/с²', label: 'Гравитация' }, (v, ph) => app.editWorld({ gravity: v }, ph))),
        this.seg([
          { value: 9.8, label: 'Земля' },
          { value: 3.7, label: 'Марс' },
          { value: 1.6, label: 'Луна' },
          { value: 0, label: 'Невесомость' },
        ], g, (v) => app.editWorld({ gravity: v })));

      const s = app.settings;
      this.section('Отображение',
        h('div', { class: 'p-checks' },
          this.check('Сетка на холсте', s.showGrid, false, (v) => app.setSetting('showGrid', v)),
          this.check('Привязка к сетке (G)', s.snap, false, (v) => app.setSetting('snap', v)),
          this.check('Векторы скорости', s.showVelocity, false, (v) => app.setSetting('showVelocity', v)),
          this.check('Нагрузка на соединения (цвет)', s.showLoads, false, (v) => app.setSetting('showLoads', v))));

      const view = app.viewScene();
      const bodies = view.parts.filter((p) => C.isBody(p));
      const mass = bodies.filter((p) => !p.isStatic).reduce((a, p) => a + (p.mass || 0), 0);
      this.section('Сводка',
        this.readout('Детали', () => String(app.viewScene().parts.filter((p) => C.isBody(p)).length)),
        this.readout('Соединения', () => String(app.viewScene().joints.length)),
        this.readout('Масса подвижных', () => U.fmt(mass, 1) + ' кг'));

      this.section('Как начать',
        h('ol', { class: 'p-steps' },
          h('li', { text: 'Выберите деталь слева и кликните по холсту (или перетащите).' }),
          h('li', { text: 'Соедините детали: «Шарнир» — по месту перекрытия, «Пружина» и «Верёвка» — двумя кликами.' }),
          h('li', { text: 'Нажмите «Пуск» (пробел). Во время симуляции тела можно тянуть мышью.' }),
          h('li', { text: '«Сброс» (R) вернёт всё как было.' })),
        this.actions(this.btn('Справка', 'help', () => this.openHelp())));
    }

    /* ================= Панель испытания ================= */

    renderChallenge() {
      const app = this.app;
      const def = app.challengeDef;
      const el = this.challengeEl;
      this.challengeLive = null;
      el.hidden = !def;
      if (!def) {
        el.textContent = '';
        return;
      }
      el.textContent = '';
      const add = (...xs) => xs.flat().forEach((x) => x && el.appendChild(x));
      const counts = app.scene.userCounts();
      const lim = def.limits;
      const chip = (label, n, max) => h('span', { class: 'chip' + (max !== undefined && n >= max ? ' full' : '') }, label + ' ' + n + (max !== undefined ? ' / ' + max : ''));
      const best = S.scores()[def.id];
      add(
        h('div', { class: 'ch-head' },
          h('span', { class: 'ch-ic', html: icon('trophy') }),
          h('div', { class: 'ch-title' }, h('b', { text: def.title }), best ? h('span', { class: 'ch-best', html: stars(best.stars) + ' рекорд ' + best.score }) : null),
          h('button', { class: 'hud-btn', type: 'button', title: 'Свернуть', 'aria-label': 'Свернуть', html: icon(el.classList.contains('collapsed') ? 'gallery' : 'close'), onclick: () => {
            el.classList.toggle('collapsed');
            this.refresh();
          } })),
      );
      if (el.classList.contains('collapsed')) return;
      add(
        h('p', { class: 'ch-goal', text: def.goal }),
        h('div', { class: 'chips' },
          chip('Детали', counts.parts, lim.parts),
          chip('Соединения', counts.joints, lim.joints),
          lim.wheels !== undefined ? chip('Колёса', counts.wheels, lim.wheels) : null,
          def.timeLimit ? h('span', { class: 'chip' }, 'Время ≤ ' + def.timeLimit + ' с') : null),
        def.allowed ? h('p', { class: 'ch-note', text: 'Можно: ' + def.allowed.map((t) => C.PARTS[t].label.toLowerCase()).join(', ') + (def.fixedSize ? ' (размер фиксирован)' : '') + (def.noStatic ? '; закреплять детали нельзя' : '') }) : null,
      );
      for (const o of def.options || []) {
        const cur = app.scene.challenge.options[o.key];
        add(h('div', { class: 'ch-opt' }, h('span', { text: o.label }), this.seg(o.values.map((v) => ({ value: v, label: v + ' ' + o.unit })), cur, (v) => app.setChallengeOption(o.key, v), app.mode === 'sim')));
      }

      const run = app.run;
      if (run) {
        const bar = h('div', { class: 'ch-bar' }, h('i'));
        const txt = h('div', { class: 'ch-status' });
        add(bar, txt);
        this.challengeLive = () => {
          const r = run.last || {};
          bar.firstChild.style.width = Math.round(U.clamp(r.progress || (run.status === 'success' ? 1 : 0), 0, 1) * 100) + '%';
          bar.className = 'ch-bar ' + run.status;
          txt.textContent = run.status === 'success' ? 'Испытание пройдено!' : r.text || '';
        };
        this.challengeLive();
        if (run.status === 'success' && !this.resultDismissed) add(this.resultCard(def, run));
        if (run.status === 'fail') {
          add(h('div', { class: 'ch-result fail' },
            h('b', { text: 'Не получилось: ' + (run.result.reason || '') }),
            h('p', { text: 'Измените конструкцию и попробуйте снова.' }),
            this.actions(this.btn('Сброс', 'reset', () => app.reset(), 'primary'))));
        }
      } else {
        add(h('p', { class: 'ch-note', text: 'Постройте решение и нажмите «Пуск» — проверка начнётся автоматически.' }));
      }
      add(this.actions(
        this.btn('Решение-образец', 'check', () => app.startChallenge(def.id, true, app.scene.challenge.options), 'small'),
        this.btn('Начать заново', 'file', () => app.startChallenge(def.id, false, app.scene.challenge.options), 'small'),
        this.btn('Выйти', 'exit', () => app.exitChallenge(), 'small', 'Превратить в обычную конструкцию без ограничений'),
      ));
    }

    resultCard(def, run) {
      const r = run.result;
      return h('div', { class: 'ch-result ok' },
        h('div', { class: 'stars', html: stars(r.stars, 3) }),
        h('div', { class: 'score' }, h('b', { text: String(r.score) }), ' очков', run.record ? h('span', { class: 'record', text: 'рекорд!' }) : null),
        h('div', { class: 'ch-stats', text: 'Время ' + U.fmt(r.time, 2) + ' с · деталей ' + r.parts + ' · соединений ' + r.joints }),
        h('p', { class: 'ch-note', text: 'Звёзды: за решение, за малое число деталей и за скорость. Попробуйте улучшить результат!' }),
        this.actions(
          this.btn('Ещё раз', 'reset', () => this.app.reset(), 'primary'),
          this.btn('Скрыть', 'close', () => {
            this.resultDismissed = true;
            this.refresh();
          }),
        ));
    }

    /* ================= Окна ================= */

    modal(title, body, opts = {}) {
      this.closeModal();
      const close = h('button', { class: 'hud-btn', type: 'button', 'aria-label': 'Закрыть', title: 'Закрыть (Esc)', html: icon('close'), onclick: () => this.closeModal() });
      const box = h('div', { class: 'modal' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'modal-head' }, h('h2', { text: title }), close),
        h('div', { class: 'modal-body' }, body));
      const back = h('div', { class: 'modal-backdrop', onclick: (e) => e.target === back && this.closeModal() }, box);
      this.$('modal-root').appendChild(back);
      return box;
    }

    closeModal() {
      this.$('modal-root').textContent = '';
    }

    /* ---------- галерея: примеры и испытания ---------- */

    openGallery(tab, welcome) {
      const app = this.app;
      const body = h('div', { class: 'gallery' });
      const tabs = h('div', { class: 'tabs', role: 'tablist' });
      const content = h('div', { class: 'cards' });
      const show = (which) => {
        for (const b of tabs.children) b.classList.toggle('active', b.dataset.tab === which);
        content.textContent = '';
        if (which === 'examples') {
          for (const ex of PL.presets.list) {
            content.appendChild(this.card(ex.build(), ex.title, ex.summary, null, [
              this.btn('Открыть', 'play', () => {
                this.closeModal();
                app.openPreset(ex.id);
              }, 'primary'),
            ]));
          }
        } else {
          const scores = S.scores();
          for (const def of CH.list) {
            const best = scores[def.id];
            const lim = def.limits;
            const meta = 'Детали ≤ ' + lim.parts + ' · соединения ≤ ' + lim.joints + (lim.wheels !== undefined ? ' · колёса ≤ ' + lim.wheels : '');
            content.appendChild(this.card(CH.environment(def.id).json(), def.title, def.summary, h('div', null,
              h('div', { class: 'card-meta', text: meta }),
              h('div', { class: 'card-best', html: best ? stars(best.stars, 3) + ' <span>рекорд ' + best.score + '</span>' : '<span>ещё не пройдено</span>' })), [
              this.btn('Начать', 'play', () => {
                this.closeModal();
                app.startChallenge(def.id, false);
              }, 'primary'),
              this.btn('Решение', 'check', () => {
                this.closeModal();
                app.startChallenge(def.id, true);
              }, '', 'Готовое решение-образец (предзагруженный пресет)'),
            ]));
          }
        }
      };
      tabs.append(
        h('button', { type: 'button', class: 'tab', 'data-tab': 'examples', role: 'tab', text: 'Примеры механизмов', onclick: () => show('examples') }),
        h('button', { type: 'button', class: 'tab', 'data-tab': 'challenges', role: 'tab', text: 'Инженерные испытания', onclick: () => show('challenges') }),
      );
      if (welcome) body.append(h('p', { class: 'lead', text: 'Добро пожаловать в лабораторию! Откройте готовый механизм или испытание — или закройте окно и стройте с нуля. Галерея всегда доступна сверху.' }));
      body.append(tabs, content);
      this.modal(tab === 'challenges' ? 'Испытания' : 'Галерея', body, { wide: true });
      show(tab || 'examples');
    }

    card(sceneData, title, text, extra, buttons) {
      const cv = h('canvas', { width: 300, height: 170, class: 'thumb' });
      try {
        PL.Renderer.thumbnail(cv, sceneData);
      } catch (e) {
        /* миниатюра не обязательна */
      }
      return h('article', { class: 'card' }, cv, h('div', { class: 'card-body' }, h('h3', { text: title }), h('p', { text }), extra || null, h('div', { class: 'card-actions' }, ...buttons)));
    }

    /* ---------- файлы: сохранения в браузере и JSON ---------- */

    openSaves(focusName) {
      const app = this.app;
      const body = h('div', { class: 'files' });
      const name = h('input', { type: 'text', class: 'p-textin', maxlength: 80, 'aria-label': 'Название сохранения' });
      name.value = app.scene.name;
      const doSave = () => {
        if (app.saveToSlot(name.value)) this.openSaves();
      };
      name.addEventListener('keydown', (e) => e.key === 'Enter' && doSave());
      body.append(h('section', { class: 'f-sec' },
        h('h3', { text: 'Сохранить в браузере' }),
        h('div', { class: 'f-row' }, name, this.btn('Сохранить', 'download', doSave, 'primary'))));

      const list = S.listSaves();
      const listEl = h('div', { class: 'save-list' });
      if (!list.length) listEl.append(h('p', { class: 'p-note', text: 'Пока нет сохранений. Они хранятся только в этом браузере — для переноса используйте JSON-файл.' }));
      for (const s of list) {
        const cv = h('canvas', { width: 120, height: 68, class: 'thumb small' });
        try {
          PL.Renderer.thumbnail(cv, s.data);
        } catch (e) {
          /* пропускаем */
        }
        const del = this.btn('', 'trash', () => {
          if (del.dataset.confirm) {
            S.deleteSlot(s.id);
            this.openSaves();
          } else {
            del.dataset.confirm = '1';
            del.classList.add('danger');
            del.querySelector('span').textContent = 'Удалить?';
          }
        }, 'icon', 'Удалить сохранение');
        listEl.append(h('div', { class: 'save-item' }, cv,
          h('div', { class: 'save-info' }, h('b', { text: s.name }), h('span', { text: dateStr(s.date) + ' · деталей ' + ((s.data && s.data.parts) || []).length })),
          h('div', { class: 'save-btns' },
            this.btn('Открыть', 'folder', () => {
              this.closeModal();
              app.loadScene(s.data, { keepCamera: true });
              app.toast('Открыто: «' + s.name + '»', 'ok');
            }, 'primary'),
            this.btn('', 'download', () => S.download(S.fileName(s.name), JSON.stringify(s.data, null, 2)) || this.toast('Скачивание недоступно', 'warn'), 'icon', 'Скачать JSON'),
            del)));
      }
      body.append(h('section', { class: 'f-sec' }, h('h3', { text: 'Мои сохранения' }), listEl));

      const ta = h('textarea', { class: 'json-area', spellcheck: 'false', 'aria-label': 'JSON конструкции' });
      ta.value = app.exportText(true);
      const linkOut = h('div', { class: 'f-link', hidden: true });
      body.append(h('section', { class: 'f-sec' },
        h('h3', { text: 'Файл JSON' }),
        h('p', { class: 'p-note', text: 'Конструкция целиком (детали, соединения, настройки мира) в формате JSON. Можно скачать файл, скопировать текст или вставить чужой JSON в поле и загрузить. Если скачивание не началось (во встроенных окнах оно бывает запрещено), нажмите «Копировать» и сохраните текст в файл .json.' }),
        h('div', { class: 'f-row wrap' },
          this.btn('Скачать .json', 'download', () => app.downloadJSON()),
          this.btn('Открыть файл…', 'upload', () => this.$('file-input').click()),
          this.btn('Копировать', 'copy', () => this.copyText(ta.value, ta)),
          this.btn('Загрузить из поля', 'upload', () => app.importText(ta.value) && this.closeModal(), '', 'Загрузить JSON, вставленный в поле ниже'),
          this.btn('Ссылка', 'link', async () => {
            try {
              const url = await app.shareLink();
              linkOut.hidden = false;
              linkOut.textContent = '';
              const inp = h('input', { type: 'text', class: 'p-textin', readonly: true });
              inp.value = url;
              const framed = window.self !== window.top;
              const note = (url.length > 8000 ? 'Ссылка длинная (' + url.length + ' симв.) — для больших сцен надёжнее JSON-файл. ' : 'Ссылка содержит всю конструкцию. ') +
                (framed ? 'Она работает, когда лаборатория открыта как сайт или файл index.html; во встроенном окне надёжнее JSON.' : '');
              linkOut.append(inp, h('span', { class: 'p-note', text: note }));
              this.copyText(url, inp);
            } catch (e) {
              this.toast('Не удалось сделать ссылку', 'error');
            }
          }, '', 'Ссылка, внутри которой записана конструкция')),
        linkOut, ta));
      this.modal('Файлы и сохранения', body, { wide: true });
      if (focusName) setTimeout(() => name.select(), 30);
    }

    copyText(text, el) {
      const done = () => this.toast('Скопировано в буфер обмена', 'ok');
      const fallback = () => {
        try {
          el.focus();
          el.select();
          if (document.execCommand('copy')) return done();
        } catch (e) {
          /* ignore */
        }
        this.toast('Не удалось скопировать автоматически: текст выделен, нажмите Ctrl+C', 'warn', 4500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    }

    /* ---------- справка ---------- */

    openHelp() {
      const k = (keys, text) => h('tr', null, h('td', null, ...keys.split(' + ').map((x, i) => [i ? ' + ' : '', h('kbd', { text: x })])), h('td', { text }));
      const body = h('div', { class: 'help' },
        h('div', { class: 'help-cols' },
          h('section', null,
            h('h3', { text: 'Режимы' }),
            h('p', { text: 'Конструктор — вы строите и настраиваете детали. Симуляция — работает физика (Matter.js). «Сброс» возвращает конструкцию в исходное состояние, «Зафиксировать» превращает текущее положение тел в новую конструкцию.' }),
            h('h3', { text: 'Детали и соединения' }),
            h('ul', null,
              h('li', { text: 'Шарнир: клик там, где перекрываются две детали, — они вращаются вокруг общей оси. Клик по одной детали — ось на фоне.' }),
              h('li', { text: 'Колесо, поставленное на корпус, само крепится осью. Инструмент «Мотор» по центру колеса превращает ось в мотор.' }),
              h('li', { text: 'Сварка скрепляет детали жёстко. Пружина и верёвка — два клика: первая деталь, затем вторая или фон.' }),
              h('li', { text: 'Соединения выдерживают нагрузку до предела прочности (в панели справа), потом ломаются.' })),
            h('h3', { text: 'Живое взаимодействие' }),
            h('ul', null,
              h('li', { text: 'Во время симуляции тела можно тянуть мышью, толкать стрелкой («Толчок») и взрывать.' }),
              h('li', { text: 'Свойства (масса, упругость, обороты мотора, гравитация) меняются прямо на ходу.' }),
              h('li', { text: 'Скорость выбранного тела видна над ним и в панели справа. Замедление ¼× и ½× — вверху.' }))),
          h('section', null,
            h('h3', { text: 'Клавиши и мышь' }),
            h('table', { class: 'keys' },
              k('Пробел', 'пуск / пауза'),
              k('R', 'сброс'),
              k('Delete', 'удалить выбранное'),
              k('Ctrl + Z', 'отменить'),
              k('Ctrl + Y', 'повторить'),
              k('Ctrl + C', 'копировать'),
              k('Ctrl + V', 'вставить под курсор'),
              k('Ctrl + D', 'дублировать с соединениями'),
              k('Ctrl + A', 'выделить всё'),
              k('Ctrl + S', 'сохранить'),
              k('Q + E', 'повернуть на ∓15°'),
              k('Стрелки', 'сдвинуть (Shift — на 10)'),
              k('G', 'привязка к сетке'),
              k('F', 'показать всё'),
              k('Esc', 'отмена / инструмент «Выбор»')),
            h('ul', null,
              h('li', { text: 'Колесо мыши — масштаб; правая или средняя кнопка — двигать вид.' }),
              h('li', { text: 'Shift + клик — добавить к выбору; рамка по пустому месту — выбрать несколько.' }),
              h('li', { text: 'Двойной клик по детали — выбрать весь механизм.' }),
              h('li', { text: 'Жёлтая точка над выбранной деталью — поворот (Shift — шаг 15°).' })),
            h('h3', { text: 'Единицы' }),
            h('p', { text: '100 пикселей = 1 метр. Масса в килограммах, скорость в м/с, нагрузка в ньютонах, импульс толчка в Н·с.' }))));
      this.modal('Справка', body, { wide: true });
    }

    /* ================= Уведомления ================= */

    toast(text, kind, ms) {
      const root = this.$('toasts');
      const el = h('div', { class: 'toast ' + (kind || 'info'), role: 'status', text });
      root.appendChild(el);
      while (root.children.length > 3) root.firstChild.remove();
      setTimeout(() => {
        el.classList.add('out');
        setTimeout(() => el.remove(), 300);
      }, ms || 3200);
    }
  }

  function stars(n, total = 3) {
    let s = '';
    for (let i = 0; i < total; i++) s += icon('star', i < n ? 'on' : 'off');
    return '<span class="star-row" aria-label="' + n + ' из ' + total + '">' + s + '</span>';
  }

  function dirName(a) {
    const names = [[0, 'вправо'], [-45, 'вправо-вверх'], [-90, 'вверх'], [-135, 'влево-вверх'], [180, 'влево'], [-180, 'влево'], [135, 'влево-вниз'], [90, 'вниз'], [45, 'вправо-вниз']];
    const hit = names.find(([v]) => v === a);
    return U.fmt(-a, 0) + '°' + (hit ? ' ' + hit[1] : '');
  }

  PL.UI = UI;
})();
