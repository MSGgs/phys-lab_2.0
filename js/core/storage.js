/*
 * storage.js — сохранение: localStorage (слоты и автосохранение) и файлы JSON.
 * Любой доступ к localStorage обёрнут в try/catch: в некоторых браузерах
 * и встроенных окнах хранилище может быть недоступно — приложение всё равно работает.
 */
(function () {
  'use strict';
  const PL = window.PL;

  const KEY_SAVES = 'physlab.saves.v1';
  const KEY_AUTOSAVE = 'physlab.autosave.v1';
  const KEY_SCORES = 'physlab.scores.v1';
  const KEY_SETTINGS = 'physlab.settings.v1';

  function read(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  const Storage = {
    /** Список сохранённых конструкций: [{id, name, date, data}] */
    listSaves() {
      const list = read(KEY_SAVES, []);
      return Array.isArray(list) ? list : [];
    },
    saveSlot(name, sceneJSON) {
      const list = Storage.listSaves();
      const existing = list.find((s) => s.name === name);
      const entry = { id: existing ? existing.id : 's' + Date.now().toString(36), name, date: Date.now(), data: sceneJSON };
      const next = [entry].concat(list.filter((s) => s !== existing));
      return write(KEY_SAVES, next) ? entry : null;
    },
    deleteSlot(id) {
      write(KEY_SAVES, Storage.listSaves().filter((s) => s.id !== id));
    },
    autosave(sceneJSON) {
      write(KEY_AUTOSAVE, sceneJSON);
    },
    loadAutosave() {
      return read(KEY_AUTOSAVE, null);
    },
    /** Лучшие результаты испытаний: { challengeId: {score, stars, time, parts} } */
    scores() {
      return read(KEY_SCORES, {});
    },
    saveScore(challengeId, result) {
      const all = Storage.scores();
      const prev = all[challengeId];
      const isRecord = !prev || result.score > prev.score;
      if (isRecord) {
        all[challengeId] = { score: result.score, stars: result.stars, time: result.time, parts: result.parts, date: Date.now() };
        write(KEY_SCORES, all);
      }
      return isRecord;
    },
    settings(defaults) {
      return Object.assign({}, defaults, read(KEY_SETTINGS, {}));
    },
    saveSettings(s) {
      write(KEY_SETTINGS, s);
    },

    /** Скачать текст как файл. В песочнице без права на загрузку вернёт false. */
    download(filename, text) {
      try {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return true;
      } catch (e) {
        return false;
      }
    },
    /** Прочитать выбранный пользователем файл как текст */
    readFile(file) {
      return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error('Не удалось прочитать файл'));
        r.readAsText(file);
      });
    },
    fileName(name) {
      const base = String(name || 'mechanism').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').slice(0, 60);
      return (base || 'mechanism') + '.json';
    },
  };

  PL.storage = Storage;
})();
