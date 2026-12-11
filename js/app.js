/*
 * app.js — состояние приложения и связь всех частей.
 *
 *  scene   — конструкция (данные), её меняет конструктор;
 *  sim     — физический мир, существует только в режиме симуляции;
 *  history — отмена/повтор (снимки сцены в JSON);
 *  run     — прохождение испытания (если сцена — испытание).
 */
(function () {
  'use strict';
  const PL = window.PL;
  const U = PL.util;
  const C = PL.catalog;
  const S = PL.storage;
  const CH = PL.challenges;

  const DEFAULT_SETTINGS = {
    showGrid: true,
    showVelocity: false,
    showLoads: true,
    snap: true,
    impulseScale: 0.08, // Н·с на пиксель экрана при «толчке» мышью
  };

  class App {
    constructor() {
      this.canvas = document.getElementById('stage');
      this.camera = new PL.Camera();
      this.renderer = new PL.Renderer(this.canvas, this.camera);
      this.settings = S.settings(DEFAULT_SETTINGS);
      this.scene = PL.Scene.blank();
      this.challengeDef = null;
      this.history = new PL.History();
      this.mode = 'edit';
      this.sim = null;
      this.paused = false;
      this.speed = 1;
      this.tool = { kind: 'select' };
      this.selection = { parts: new Set(), joints: new Set() };
      this.run = null;
      this.runReported = false;
      this.liveNoticeShown = false;
      this.clipboard = null;
      this.pendingEdit = null;
      this.goalsActive = new Set();
      this.impulse = { J: 10, angle: -30 }; // толчок из панели свойств: Н·с и направление (°)
      this.lastT = 0;

      this.editor = new PL.Editor(this, this.canvas);
      this.ui = new PL.UI(this);
      this.saveSoon = U.debounce(() => S.autosave(this.sceneForSave()), 500);

      window.addEventListener('resize', () => this.resize());
      if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(this.canvas);
      this.resize();
      this.boot();
      requestAnimationFrame((t) => this.loop(t));
    }

    /* ================= Запуск ================= */

    boot() {
      const shared = this.readSharedHash();
      if (shared) {
        shared.then((data) => {
          if (data) {
            this.loadScene(data, { noHistory: true });
            this.toast('Открыта конструкция из ссылки', 'info');
          }
        });
      }
      const auto = S.loadAutosave();
      if (auto) {
        try {
          this.loadScene(auto, { noHistory: true, keepCamera: true });
          return;
        } catch (e) {
          /* повреждённое автосохранение — открываем пример */
        }
      }
      this.loadScene(PL.presets.get('engine').build(), { noHistory: true });
      this.ui.openGallery('examples', true);
    }

    /* ================= Доступ к данным ================= */

    /** Сцена, которую сейчас видно: живой мир в симуляции или конструкция */
    viewScene() {
      return this.sim ? this.sim.scene : this.scene;
    }

    poseOf(part) {
      return this.sim ? this.sim.getPose(part) : part;
    }

    /** Мировые точки соединения {a, b} */
    jointWorld(j) {
      if (this.sim) {
        const an = this.sim.jointAnchors(j.id);
        if (!an) return null;
        if (an.length === 2) {
          const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
          return { a: mid(an[0].a, an[1].a), b: mid(an[0].b, an[1].b) };
        }
        return an[0];
      }
      const A = this.scene.part(j.a);
      if (!A) return null;
      const a = U.toWorld(A, j.la);
      if (!j.b) return { a, b: { x: j.lb.x, y: j.lb.y } };
      const B = this.scene.part(j.b);
      return B ? { a, b: U.toWorld(B, j.lb) } : null;
    }

    sceneForSave() {
      const data = this.scene.toJSON();
      data.camera = this.camera.toJSON();
      return data;
    }

    /* ================= История ================= */

    snapshot() {
      return JSON.stringify(this.scene.toJSON());
    }

    restore(snap) {
      this.scene = new PL.Scene(JSON.parse(snap));
      this.challengeDef = this.scene.challenge ? CH.get(this.scene.challenge.id) : null;
      this.pruneSelection();
    }

    /** Зафиксировать изменение: before — снимок до него */
    commit(before) {
      if (before && before !== this.snapshot()) this.history.record(before);
      this.changed();
    }

    mutate(fn) {
      this.commitPendingEdit();
      const before = this.snapshot();
      const r = fn();
      this.commit(before);
      return r;
    }

    changed() {
      this.saveSoon();
      this.ui.refresh();
    }

    undo() {
      this.commitPendingEdit();
      if (this.mode === 'sim') this.reset();
      const prev = this.history.undo(this.snapshot());
      if (!prev) return this.toast('Нечего отменять', 'info');
      this.restore(prev);
      this.changed();
    }

    redo() {
      this.commitPendingEdit();
      if (this.mode === 'sim') this.reset();
      const next = this.history.redo(this.snapshot());
      if (!next) return this.toast('Нечего повторять', 'info');
      this.restore(next);
      this.changed();
    }

    /* ================= Загрузка сцен ================= */

    loadScene(data, opts = {}) {
      const scene = data instanceof PL.Scene ? data : new PL.Scene(data);
      if (this.sim) this.reset(true);
      this.commitPendingEdit();
      if (!opts.noHistory) this.history.record(this.snapshot());
      this.scene = scene;
      this.challengeDef = scene.challenge ? CH.get(scene.challenge.id) : null;
      if (scene.challenge && !this.challengeDef) scene.challenge = null;
      this.selection = { parts: new Set(), joints: new Set() };
      this.editor.pending = null;
      this.ui.resultDismissed = false;
      this.setTool({ kind: 'select' });
      this.changed();
      this.ui.renderAll();
      if (opts.keepCamera && scene.camera) Object.assign(this.camera, { x: scene.camera.x, y: scene.camera.y, zoom: U.clamp(scene.camera.zoom, 0.12, 5) });
      else this.fitView();
    }

    newScene() {
      this.loadScene(PL.Scene.blank());
      this.toast('Новая конструкция. Выберите деталь слева и кликните по холсту', 'info');
    }

    openPreset(id) {
      const p = PL.presets.get(id);
      if (!p) return;
      this.loadScene(p.build());
      this.toast('«' + p.title + '» — нажмите «Пуск» или пробел', 'info');
    }

    startChallenge(id, withSolution, options) {
      const def = CH.get(id);
      if (!def) return;
      const data = withSolution ? CH.solution(id, options) : CH.environment(id, options).json();
      this.loadScene(data);
      this.toast(withSolution ? 'Решение-образец: нажмите «Пуск», чтобы проверить' : 'Испытание «' + def.title + '». Постройте решение и нажмите «Пуск»', 'info');
    }

    /** Изменить параметр испытания (например, массу груза), сохранив постройку */
    setChallengeOption(key, value) {
      const def = this.challengeDef;
      if (!def) return;
      if (this.sim) this.reset(true);
      const opts = Object.assign({}, this.scene.challenge.options, { [key]: value });
      const env = CH.environment(def.id, opts).json();
      const oldLocked = this.scene.parts.filter((p) => p.locked);
      const map = new Map();
      oldLocked.forEach((p, i) => env.parts[i] && map.set(p.id, env.parts[i].id));
      const userParts = this.scene.parts.filter((p) => !p.locked).map((p) => U.clone(p));
      const userJoints = this.scene.joints.filter((j) => !j.locked).map((j) => {
        const c = U.clone(j);
        if (map.has(c.a)) c.a = map.get(c.a);
        if (c.b && map.has(c.b)) c.b = map.get(c.b);
        return c;
      });
      env.parts.push(...userParts);
      env.joints.push(...userJoints);
      env.name = this.scene.name;
      const before = this.snapshot();
      this.scene = new PL.Scene(env);
      this.pruneSelection();
      this.commit(before);
    }

    /** Выйти из испытания: всё становится обычной редактируемой конструкцией */
    exitChallenge() {
      if (!this.challengeDef) return;
      if (this.sim) this.reset(true);
      this.mutate(() => {
        this.scene.challenge = null;
        for (const p of this.scene.parts) {
          delete p.locked;
          delete p.lockSize;
        }
        for (const j of this.scene.joints) delete j.locked;
        this.challengeDef = null;
      });
      this.toast('Теперь это обычная конструкция: все детали можно менять', 'info');
    }

    /* ================= Режимы ================= */

    startSim() {
      this.commitPendingEdit();
      this.editor.pending = null;
      this.setHint(null);
      this.sim = new PL.Simulation(this.scene.toJSON(), {
        onBreak: (rec) => this.onBreak(rec),
        onLost: (part) => this.onLost(part),
      });
      this.sim.speed = this.speed;
      this.mode = 'sim';
      this.paused = false;
      this.run = this.challengeDef ? new CH.Run(this.challengeDef, this.scene) : null;
      this.runReported = false;
      this.liveNoticeShown = false;
      this.ui.resultDismissed = false;
      if (this.tool.kind === 'part' && this.challengeDef) this.setTool({ kind: 'select' });
      this.ui.refresh();
    }

    play() {
      if (this.mode === 'edit') this.startSim();
      this.paused = false;
      this.ui.refresh();
    }

    pause() {
      if (this.mode !== 'sim') return;
      this.paused = true;
      this.ui.refresh();
    }

    togglePlay() {
      if (this.mode === 'edit' || this.paused) this.play();
      else this.pause();
    }

    /** Один кадр симуляции (на паузе) */
    stepOnce() {
      if (this.mode === 'edit') this.startSim();
      this.paused = true;
      this.sim.stepFrame();
      this.afterSimFrame();
      this.ui.refresh();
    }

    /** Сброс: выбросить физический мир и вернуться к конструкции */
    reset(silent) {
      if (!this.sim) {
        if (!silent) this.toast('Конструкция уже в исходном состоянии', 'info');
        return;
      }
      this.editor.drag = null;
      this.sim.destroy();
      this.sim = null;
      this.mode = 'edit';
      this.paused = false;
      this.run = null;
      this.goalsActive.clear();
      this.pruneSelection();
      this.ui.refresh();
    }

    setSpeed(s) {
      this.speed = s;
      if (this.sim) this.sim.speed = s;
      this.ui.refresh();
    }

    /** Текущее состояние мира становится новой конструкцией */
    bake() {
      if (!this.sim) return this.toast('«Зафиксировать» работает во время симуляции: текущее положение деталей станет конструкцией', 'info');
      if (this.challengeDef) return this.toast('В испытании фиксировать положение нельзя', 'warn');
      const data = this.sim.bake();
      const before = this.snapshot();
      this.reset(true);
      this.scene = new PL.Scene(data);
      this.pruneSelection();
      this.commit(before);
      this.toast('Положение деталей зафиксировано как конструкция', 'ok');
    }

    /** Вмешательство рукой в испытание: результат не засчитывается */
    noteInterference() {
      if (this.run && this.run.status === 'running') {
        this.run.status = 'void';
        this.run.last = { status: 'void', text: 'Вы вмешались в испытание — результат не засчитывается. «Сброс» — попробовать снова.' };
        this.toast('Вмешательство в испытание: результат не будет засчитан', 'warn');
        this.ui.refresh();
      }
    }

    liveNotice() {
      if (this.liveNoticeShown) return;
      this.liveNoticeShown = true;
      this.toast('Изменение только в работающей симуляции. После «Сброса» оно пропадёт; чтобы оставить — «Зафиксировать»', 'info', 5200);
    }

    onBreak(rec) {
      this.toast(C.jointLabel(rec.joint) + ' разрушен: нагрузка ' + Math.round(rec.load) + ' Н', 'warn');
      this.ui.refresh();
    }

    onLost(part) {
      if (this.selection.parts.delete(part.id)) this.ui.refresh();
    }

    /* ================= Кадр ================= */

    loop(t) {
      const dt = this.lastT ? Math.min(t - this.lastT, 100) : 16;
      this.lastT = t;
      try {
        if (this.sim && !this.paused) this.sim.advance(dt);
        if (this.sim) this.afterSimFrame();
        this.render();
        this.ui.tick(t);
      } catch (e) {
        console.error(e);
      }
      requestAnimationFrame((tt) => this.loop(tt));
    }

    afterSimFrame() {
      const sim = this.sim;
      this.goalsActive.clear();
      for (const g of sim.scene.parts) {
        if (g.type !== 'goal') continue;
        for (const b of sim.bodies.values()) {
          if (b.isStatic || b.isSensor) continue;
          const lp = U.toLocal(g, b.position);
          if (Math.abs(lp.x) <= g.w / 2 && Math.abs(lp.y) <= g.h / 2) {
            this.goalsActive.add(g.id);
            break;
          }
        }
      }
      if (this.run) {
        this.run.update(sim);
        if (this.run.status !== 'running' && this.run.status !== 'void' && !this.runReported) {
          this.runReported = true;
          if (this.run.status === 'success') this.run.record = S.saveScore(this.challengeDef.id, this.run.result);
          this.ui.refresh();
        }
      }
    }

    render() {
      this.renderer.render({
        scene: this.viewScene(),
        poseOf: (p) => this.poseOf(p),
        sim: this.sim,
        mode: this.mode,
        selection: this.selection,
        hover: this.editor.hover,
        overlay: this.editor.overlay(),
        settings: this.settings,
        goalsActive: this.goalsActive,
        time: this.sim ? this.sim.time : 0,
      });
    }

    resize() {
      const r = this.canvas.getBoundingClientRect();
      if (r.width === this.camera.w && r.height === this.camera.h && this.canvas.width) return;
      this.renderer.resize();
    }

    /** Показать всю конструкцию; панель испытания не должна её закрывать */
    fitView() {
      this.resize();
      const cam = this.camera;
      const b = this.viewScene().focusBounds((p) => this.poseOf(p));
      const pad = Math.min(60, Math.max(20, Math.min(cam.w, cam.h) * 0.06));
      const bw = Math.max(b.maxX - b.minX, 50);
      const bh = Math.max(b.maxY - b.minY, 50);
      const regions = [{ x: 0, y: 0, w: cam.w, h: cam.h }];
      const panel = this.ui && this.ui.challengeEl;
      if (panel && !panel.hidden && panel.offsetWidth) {
        const pw = panel.offsetWidth + 16;
        const ph = panel.offsetHeight + 16;
        regions[0] = { x: pw, y: 0, w: cam.w - pw, h: cam.h };
        regions.push({ x: 0, y: ph, w: cam.w, h: cam.h - ph });
      }
      let best = null;
      for (const r of regions) {
        if (r.w < 120 || r.h < 120) continue;
        const z = Math.min((r.w - pad * 2) / bw, (r.h - pad * 2) / bh);
        if (!best || z > best.z) best = { r, z };
      }
      if (!best) best = { r: { x: 0, y: 0, w: cam.w, h: cam.h }, z: Math.min((cam.w - pad * 2) / bw, (cam.h - pad * 2) / bh) };
      cam.zoom = U.clamp(best.z, 0.12, 2.5);
      const rcx = best.r.x + best.r.w / 2;
      const rcy = best.r.y + best.r.h / 2;
      cam.x = (b.minX + b.maxX) / 2 - (rcx - cam.w / 2) / cam.zoom;
      cam.y = (b.minY + b.maxY) / 2 - (rcy - cam.h / 2) / cam.zoom;
      if (this.ui && this.ui.updateZoom) this.ui.updateZoom();
    }

    zoomBy(f) {
      this.camera.zoomAt({ x: this.camera.w / 2, y: this.camera.h / 2 }, f);
      this.ui.updateZoom();
    }

    /* ================= Инструменты и выбор ================= */

    setTool(tool) {
      this.tool = tool;
      if (this.editor) this.editor.pending = null;
      let hint = null;
      if (tool.kind === 'part') hint = C.PARTS[tool.type].desc + ' Кликните по холсту. Shift — поставить несколько.';
      if (tool.kind === 'joint') hint = C.JOINTS[tool.type].desc;
      if (tool.kind === 'impulse') hint = this.mode === 'sim' ? 'Потяните от тела: длина стрелки — сила толчка.' : 'В конструкторе стрелка задаёт начальную скорость тела. Во время симуляции — толкает.';
      if (tool.kind === 'explode') hint = 'Кликните во время симуляции — взрыв разбросает тела вокруг.';
      this.setHint(hint);
      if (this.ui) this.ui.refreshTools();
    }

    setHint(text) {
      this.hint = text;
      if (this.ui) this.ui.setHint(text);
    }

    select(parts, joints, additive) {
      this.commitPendingEdit();
      if (!additive) {
        this.selection = { parts: new Set(parts), joints: new Set(joints) };
      } else {
        for (const id of parts) this.selection.parts.has(id) ? this.selection.parts.delete(id) : this.selection.parts.add(id);
        for (const id of joints) this.selection.joints.has(id) ? this.selection.joints.delete(id) : this.selection.joints.add(id);
      }
      this.ui.refresh(true);
    }

    selectAll() {
      const scene = this.viewScene();
      const parts = scene.parts.filter((p) => !p.locked).map((p) => p.id);
      const set = new Set(parts);
      this.select(parts, scene.joints.filter((j) => set.has(j.a) && (!j.b || set.has(j.b))).map((j) => j.id));
    }

    selectGroup(partId) {
      const scene = this.viewScene();
      const group = scene.connectedGroup(partId);
      this.select([...group], scene.joints.filter((j) => group.has(j.a) && (!j.b || group.has(j.b))).map((j) => j.id));
    }

    pruneSelection() {
      const scene = this.viewScene();
      for (const id of [...this.selection.parts]) if (!scene.part(id)) this.selection.parts.delete(id);
      for (const id of [...this.selection.joints]) if (!scene.joint(id)) this.selection.joints.delete(id);
    }

    setSetting(key, value) {
      this.settings[key] = value;
      S.saveSettings(this.settings);
      if (key === 'snap') this.toast(value ? 'Привязка к сетке включена (G)' : 'Привязка к сетке выключена (G)', 'info');
      this.ui.refresh();
    }

    /* ================= Изменение конструкции ================= */

    /** Проверка испытания перед добавлением; возвращает текст запрета или null */
    blockedByChallenge(kind, type) {
      const def = this.challengeDef;
      if (!def) return null;
      if (this.mode === 'sim') return 'Во время испытания конструкцию менять нельзя. Нажмите «Сброс»';
      return kind === 'part' ? CH.canAddPart(def, this.scene, type) : CH.canAddJoint(def, this.scene);
    }

    addPart(type, x, y) {
      const why = this.blockedByChallenge('part', type);
      if (why) {
        this.toast(why, 'warn');
        return null;
      }
      const part = C.makePart(type, U.round(x, 2), U.round(y, 2));
      // колесо, поставленное на подвижную деталь, сразу крепится к ней осью
      let carrier = null;
      if (type === 'wheel') {
        carrier = this.editor.partsAt({ x, y }, { bodiesOnly: true, tol: 0 }).find((p) => {
          const b = this.sim && this.sim.body(p.id);
          return b ? !b.isStatic : !p.isStatic;
        }) || null;
        if (carrier && this.blockedByChallenge('joint')) carrier = null;
      }
      let axle = null;
      if (carrier) {
        axle = C.makeJoint('hinge');
        axle.a = part.id;
        axle.b = carrier.id;
        axle.la = { x: 0, y: 0 };
        axle.lb = U.toLocal(this.poseOf(carrier), part);
      }
      if (this.mode === 'edit') {
        this.mutate(() => {
          this.scene.addPart(part);
          if (axle) this.scene.addJoint(axle);
          if (this.challengeDef) CH.applyRules(this.challengeDef, this.scene);
        });
      } else {
        this.sim.addPart(part);
        if (axle) this.sim.addJoint(axle);
        this.liveNotice();
      }
      this.select([part.id], []);
      if (axle) this.toast('Колесо прикреплено осью к детали «' + (carrier.name || C.PARTS[carrier.type].label) + '». Инструмент «Мотор» по центру колеса включит привод', 'ok', 4800);
      return part;
    }

    addJoint(j) {
      const why = this.blockedByChallenge('joint');
      if (why) {
        this.toast(why, 'warn');
        return null;
      }
      const scene = this.viewScene();
      const A = scene.part(j.a);
      const B = j.b ? scene.part(j.b) : null;
      if (this.mode === 'edit') {
        this.mutate(() => {
          this.scene.addJoint(j);
          if (this.challengeDef) CH.applyRules(this.challengeDef, this.scene);
        });
      } else {
        this.sim.addJoint(j);
        this.noteInterference();
        this.liveNotice();
      }
      this.select([], [j.id]);
      const nm = (p) => (p ? p.name || C.PARTS[p.type].label : 'фон');
      this.toast(C.jointLabel(j) + ': ' + nm(A) + ' — ' + nm(B), 'ok');
      return j;
    }

    enableMotor(jointId) {
      const j = this.viewScene().joint(jointId);
      if (!j) return;
      if (j.locked) return this.toast('Это соединение окружения испытания', 'warn');
      this.editJoint(jointId, { motor: Object.assign({}, j.motor, { enabled: true }) });
      this.select([], [jointId]);
      this.toast('Шарнир стал мотором. Скорость и мощность — в панели справа', 'ok');
    }

    deleteSelection() {
      const scene = this.viewScene();
      const parts = [...this.selection.parts].map((id) => scene.part(id)).filter((p) => p && !p.locked);
      const joints = [...this.selection.joints].map((id) => scene.joint(id)).filter((j) => j && !j.locked);
      if (!parts.length && !joints.length) {
        if (this.selection.parts.size || this.selection.joints.size) this.toast('Детали окружения испытания удалить нельзя', 'warn');
        return;
      }
      if (this.mode === 'edit') {
        this.mutate(() => {
          joints.forEach((j) => this.scene.removeJoint(j.id));
          parts.forEach((p) => this.scene.removePart(p.id));
        });
      } else {
        if (this.challengeDef) return this.toast('Во время испытания удалять нельзя. Нажмите «Сброс»', 'warn');
        joints.forEach((j) => this.sim.removeJoint(j.id));
        parts.forEach((p) => this.sim.removePart(p.id));
        this.liveNotice();
      }
      this.select([], []);
    }

    /* ---------- копирование и дублирование групп (вариант D) ---------- */

    copy(silent) {
      const scene = this.viewScene();
      const parts = [...this.selection.parts].map((id) => scene.part(id)).filter((p) => p && !p.locked);
      if (!parts.length) {
        this.toast('Сначала выберите детали (двойной клик — механизм целиком)', 'info');
        return false;
      }
      const ids = new Set(parts.map((p) => p.id));
      const joints = scene.joints.filter((j) => {
        if (!ids.has(j.a) || (j.b && !ids.has(j.b))) return false;
        const rec = this.sim && this.sim.jointRecord(j.id);
        return !rec || !rec.broken;
      });
      const pp = parts.map((p) => {
        const c = U.clone(p);
        const pose = this.poseOf(p);
        Object.assign(c, { x: U.round(pose.x, 2), y: U.round(pose.y, 2), angle: U.round(pose.angle, 5) });
        delete c.lost;
        return c;
      });
      let b = null;
      for (const p of pp) {
        const bb = C.bounds(p, p);
        b = b ? { minX: Math.min(b.minX, bb.minX), minY: Math.min(b.minY, bb.minY), maxX: Math.max(b.maxX, bb.maxX), maxY: Math.max(b.maxY, bb.maxY) } : bb;
      }
      this.clipboard = { parts: pp, joints: U.clone(joints), bounds: b };
      if (!silent) this.toast('Скопировано: деталей ' + pp.length + ', соединений ' + joints.length + '. Ctrl+V — вставить', 'info');
      return true;
    }

    paste(at) {
      const cb = this.clipboard;
      if (!cb) return this.toast('Буфер пуст: выберите детали и нажмите Ctrl+C', 'info');
      const cx = (cb.bounds.minX + cb.bounds.maxX) / 2;
      const cy = (cb.bounds.minY + cb.bounds.maxY) / 2;
      let dx = 40;
      let dy = 40;
      if (at) {
        dx = this.editor.snap(at.x - cx);
        dy = this.editor.snap(at.y - cy);
      }
      this.insertGroup(cb, dx, dy);
    }

    duplicate() {
      if (!this.copy(true)) return;
      const b = this.clipboard.bounds;
      this.insertGroup(this.clipboard, this.editor.snap(b.maxX - b.minX + 30), 0);
    }

    /** Дублировать механизм целиком: все связанные детали вместе с соединениями */
    duplicateGroup(partId) {
      this.selectGroup(partId);
      this.duplicate();
    }

    insertGroup(cb, dx, dy) {
      const def = this.challengeDef;
      if (def) {
        if (this.mode === 'sim') return this.toast('Во время испытания конструкцию менять нельзя', 'warn');
        const c = this.scene.userCounts();
        const bodies = cb.parts.filter((p) => C.isBody(p));
        if (def.allowed && bodies.some((p) => !def.allowed.includes(p.type))) return this.toast('В копии есть детали, запрещённые в этом испытании', 'warn');
        if (def.limits.parts !== undefined && c.parts + bodies.length > def.limits.parts) return this.toast('Не хватает лимита деталей: ' + c.parts + ' + ' + bodies.length + ' > ' + def.limits.parts, 'warn');
        if (def.limits.joints !== undefined && c.joints + cb.joints.length > def.limits.joints) return this.toast('Не хватает лимита соединений', 'warn');
        const wheels = bodies.filter((p) => p.type === 'wheel').length;
        if (def.limits.wheels !== undefined && c.wheels + wheels > def.limits.wheels) return this.toast('Не хватает лимита колёс', 'warn');
      }
      const idMap = new Map();
      const parts = cb.parts.map((p) => {
        const c = U.clone(p);
        c.id = U.uid('p');
        idMap.set(p.id, c.id);
        c.x = U.round(c.x + dx, 2);
        c.y = U.round(c.y + dy, 2);
        delete c.locked;
        delete c.role;
        return c;
      });
      const joints = cb.joints.map((j) => {
        const c = U.clone(j);
        c.id = U.uid('j');
        c.a = idMap.get(j.a);
        c.b = j.b ? idMap.get(j.b) : null;
        if (!j.b) c.lb = { x: U.round(j.lb.x + dx, 2), y: U.round(j.lb.y + dy, 2) };
        delete c.locked;
        return c;
      });
      if (this.mode === 'edit') {
        this.mutate(() => {
          parts.forEach((p) => this.scene.addPart(p));
          joints.forEach((j) => this.scene.addJoint(j));
          if (def) CH.applyRules(def, this.scene);
        });
      } else {
        parts.forEach((p) => this.sim.addPart(Object.assign(p, { vx: 0, vy: 0 })));
        joints.forEach((j) => this.sim.addJoint(j));
        this.liveNotice();
      }
      this.select(parts.map((p) => p.id), joints.map((j) => j.id));
      this.toast('Добавлена копия: деталей ' + parts.length + ', соединений ' + joints.length, 'ok');
    }

    /* ---------- перемещение и поворот выделенного ---------- */

    movableSelection() {
      if (this.mode !== 'edit') return [];
      return [...this.selection.parts].map((id) => this.scene.part(id)).filter((p) => p && !p.locked);
    }

    nudgeSelection(dx, dy) {
      const parts = this.movableSelection();
      if (!parts.length) return;
      this.mutate(() => {
        for (const p of parts) {
          p.x = U.round(p.x + dx, 2);
          p.y = U.round(p.y + dy, 2);
        }
        PL.Editor.reanchor(this.scene, new Set(parts.map((p) => p.id)));
      });
    }

    rotateSelection(deg) {
      const parts = this.movableSelection();
      if (!parts.length) {
        if (this.mode === 'sim') this.toast('Поворачивать детали можно в конструкторе', 'info');
        return;
      }
      const a = U.rad(deg);
      const c = parts.length === 1 ? { x: parts[0].x, y: parts[0].y } : {
        x: parts.reduce((s, p) => s + p.x, 0) / parts.length,
        y: parts.reduce((s, p) => s + p.y, 0) / parts.length,
      };
      this.mutate(() => {
        for (const p of parts) {
          const r = U.rot({ x: p.x - c.x, y: p.y - c.y }, a);
          p.x = U.round(c.x + r.x, 2);
          p.y = U.round(c.y + r.y, 2);
          p.angle = U.round(U.normAngle((p.angle || 0) + a), 5);
        }
        PL.Editor.reanchor(this.scene, new Set(parts.map((p) => p.id)));
      });
    }

    /* ---------- правка свойств из панели ---------- */

    /**
     * Изменить свойства детали. phase: 'live' — во время перетаскивания
     * ползунка (без записи в историю), 'commit' — окончательно.
     * В симуляции изменение сразу применяется и к живому телу.
     */
    editPart(id, props, phase = 'commit') {
      props = Object.assign({}, props);
      const part = this.scene.part(id);
      const simPart = this.sim ? this.sim.scene.part(id) : null;
      const base = part || simPart;
      const onlyVisual = Object.keys(props).every((k) => k === 'trail');
      if (!base || (base.locked && !onlyVisual)) return;
      const def = C.PARTS[base.type];
      // при изменении размера масса меняется вместе с объёмом (плотность та же)
      const geo = ['w', 'h', 'r'].some((k) => props[k] !== undefined && props[k] !== base[k]);
      if (geo && props.mass === undefined && def.density && base.mass) {
        const k = C.area(Object.assign({}, base, props)) / C.area(base);
        props.mass = U.round(U.clamp(base.mass * k, 0.01, 100000), 3);
      }
      if (this.challengeDef && this.challengeDef.noStatic) delete props.isStatic;
      if (part) {
        if (!this.pendingEdit) this.pendingEdit = this.snapshot();
        Object.assign(part, props);
        if (['x', 'y', 'angle'].some((k) => k in props)) PL.Editor.reanchor(this.scene, new Set([id]));
      }
      if (simPart) {
        const data = Object.assign(U.clone(simPart), props);
        this.sim.updatePart(data);
        if (this.mode === 'sim' && phase === 'commit' && !onlyVisual) this.noteInterference();
      }
      if (phase === 'commit') this.commitPendingEdit();
      else this.ui.refreshCanvasOnly();
    }

    editJoint(id, props, phase = 'commit') {
      const j = this.scene.joint(id);
      const simJ = this.sim ? this.sim.scene.joint(id) : null;
      const base = j || simJ;
      if (!base || base.locked) return;
      if (j) {
        if (!this.pendingEdit) this.pendingEdit = this.snapshot();
        Object.assign(j, U.clone(props));
      }
      if (simJ) {
        this.sim.updateJoint(Object.assign(U.clone(simJ), U.clone(props)));
        if (this.mode === 'sim' && phase === 'commit') this.noteInterference();
      }
      if (phase === 'commit') this.commitPendingEdit();
    }

    editWorld(props, phase = 'commit') {
      if (!this.pendingEdit) this.pendingEdit = this.snapshot();
      if (props.gravity !== undefined) {
        this.scene.world.gravity = props.gravity;
        if (this.sim) this.sim.setGravity(props.gravity);
      }
      if (props.name !== undefined) this.scene.name = props.name.slice(0, 80) || 'Без названия';
      if (props.description !== undefined) this.scene.description = props.description.slice(0, 1000);
      if (phase === 'commit') this.commitPendingEdit();
    }

    commitPendingEdit() {
      if (!this.pendingEdit) return;
      const before = this.pendingEdit;
      this.pendingEdit = null;
      this.commit(before);
    }

    /** Толчок из панели свойств (вариант A): импульс J Н·с под углом angle° */
    pushSelected(partId) {
      if (this.mode === 'edit') this.startSim();
      const part = this.sim.scene.part(partId);
      const body = this.sim.body(partId);
      if (!part || !body || body.isStatic) return this.toast('Эту деталь толкнуть нельзя', 'warn');
      const a = U.rad(this.impulse.angle);
      const J = { x: Math.cos(a) * this.impulse.J, y: Math.sin(a) * this.impulse.J };
      this.sim.applyImpulse(partId, body.position, J);
      this.noteInterference();
      if (this.paused) this.paused = false;
      this.ui.refresh();
    }

    /* ================= Сохранение ================= */

    saveToSlot(name) {
      const nm = (name || this.scene.name || 'Без названия').trim().slice(0, 80);
      if (nm !== this.scene.name) this.editWorld({ name: nm });
      const entry = S.saveSlot(nm, this.sceneForSave());
      if (entry) this.toast('Сохранено в браузере: «' + nm + '»', 'ok');
      else this.toast('Не удалось сохранить: хранилище браузера недоступно. Используйте JSON-файл', 'error', 5000);
      return entry;
    }

    exportText(pretty = true) {
      const data = this.sceneForSave();
      return JSON.stringify(data, null, pretty ? 2 : 0);
    }

    downloadJSON() {
      const ok = S.download(S.fileName(this.scene.name), this.exportText(true));
      if (!ok) this.toast('Скачивание недоступно здесь. Скопируйте JSON из окна', 'warn');
      return ok;
    }

    importText(text) {
      try {
        const scene = PL.Scene.fromJSON(text);
        this.loadScene(scene, { keepCamera: true });
        this.toast('Загружено: «' + scene.name + '» — деталей ' + scene.parts.length + ', соединений ' + scene.joints.length, 'ok');
        return true;
      } catch (e) {
        this.toast('Не удалось загрузить: ' + e.message, 'error', 5000);
        return false;
      }
    }

    importFile(file) {
      return S.readFile(file).then((text) => this.importText(text), (e) => this.toast(e.message, 'error'));
    }

    /* ---------- ссылка на конструкцию ---------- */

    async shareLink() {
      const text = this.exportText(false);
      let payload;
      if (window.CompressionStream) {
        const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        const buf = new Uint8Array(await new Response(stream).arrayBuffer());
        payload = 'z' + b64url(buf);
      } else payload = 'j' + b64url(new TextEncoder().encode(text));
      const base = location.href.split('#')[0];
      return base + '#scene=' + payload;
    }

    readSharedHash() {
      const m = /#scene=([zj])([A-Za-z0-9_-]+)/.exec(location.hash || '');
      if (!m) return null;
      const bytes = fromB64url(m[2]);
      const run = async () => {
        let text;
        if (m[1] === 'z') {
          if (!window.DecompressionStream) throw new Error('Браузер не умеет распаковывать ссылку');
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          text = await new Response(stream).text();
        } else text = new TextDecoder().decode(bytes);
        try {
          history.replaceState(null, '', location.href.split('#')[0]);
        } catch (e) {
          /* в песочнице может быть запрещено */
        }
        return PL.Scene.fromJSON(text);
      };
      return run().catch((e) => {
        this.toast('Ссылка повреждена: ' + e.message, 'error');
        return null;
      });
    }

    toast(text, kind, ms) {
      if (this.ui) this.ui.toast(text, kind, ms);
    }
  }

  function b64url(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64url(str) {
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  PL.App = App;
  window.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
  });
})();
