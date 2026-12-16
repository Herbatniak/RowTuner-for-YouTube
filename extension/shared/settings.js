(() => {
  'use strict';

  const STORAGE_KEY = 'rtSettings';
  const VALID_LANGUAGES = ['auto', 'en', 'pl', 'es', 'de', 'fr', 'pt_BR', 'ja', 'ko'];

  const DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: 1,
    enabled: true,
    videosPerRow: 5,
    shortsPerRow: 7,
    syncShortsWithVideos: true,
    forceExactColumns: false,
    applyHome: true,
    applySubscriptions: true,
    applyChannel: true,
    hideAvatar: false,
    showFullTitle: false,
    fontScale: 100,
    compactLayout: false,
    hideShorts: false,
    hidePosts: false,
    hidePlayables: false,
    language: 'auto',
  });

  function clampInt(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function snapFontScale(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    const clamped = Math.min(120, Math.max(80, num));
    return Math.round(clamped / 5) * 5;
  }

  function sanitizeBool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      schemaVersion: 1,
      enabled: sanitizeBool(src.enabled, DEFAULT_SETTINGS.enabled),
      videosPerRow: clampInt(src.videosPerRow, 1, 12, DEFAULT_SETTINGS.videosPerRow),
      shortsPerRow: clampInt(src.shortsPerRow, 2, 14, DEFAULT_SETTINGS.shortsPerRow),
      syncShortsWithVideos: sanitizeBool(src.syncShortsWithVideos, DEFAULT_SETTINGS.syncShortsWithVideos),
      forceExactColumns: sanitizeBool(src.forceExactColumns, DEFAULT_SETTINGS.forceExactColumns),
      applyHome: sanitizeBool(src.applyHome, DEFAULT_SETTINGS.applyHome),
      applySubscriptions: sanitizeBool(src.applySubscriptions, DEFAULT_SETTINGS.applySubscriptions),
      applyChannel: sanitizeBool(src.applyChannel, DEFAULT_SETTINGS.applyChannel),
      hideAvatar: sanitizeBool(src.hideAvatar, DEFAULT_SETTINGS.hideAvatar),
      showFullTitle: sanitizeBool(src.showFullTitle, DEFAULT_SETTINGS.showFullTitle),
      fontScale: snapFontScale(src.fontScale, DEFAULT_SETTINGS.fontScale),
      compactLayout: sanitizeBool(src.compactLayout, DEFAULT_SETTINGS.compactLayout),
      hideShorts: sanitizeBool(src.hideShorts, DEFAULT_SETTINGS.hideShorts),
      hidePosts: sanitizeBool(src.hidePosts, DEFAULT_SETTINGS.hidePosts),
      hidePlayables: sanitizeBool(src.hidePlayables, DEFAULT_SETTINGS.hidePlayables),
      language: VALID_LANGUAGES.includes(src.language) ? src.language : DEFAULT_SETTINGS.language,
    };
  }

  function parseImportedJson(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      return { ok: false, errorCode: 'EMPTY_JSON' };
    }
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, errorCode: 'INVALID_STRUCTURE' };
      }
      return { ok: true, settings: sanitizeSettings(parsed) };
    } catch {
      return { ok: false, errorCode: 'INVALID_JSON' };
    }
  }

  function getExtApi() {
    if (typeof globalThis.browser !== 'undefined' && globalThis.browser?.storage) {
      return globalThis.browser;
    }
    if (typeof globalThis.chrome !== 'undefined' && globalThis.chrome?.storage) {
      return globalThis.chrome;
    }
    return null;
  }

  async function loadSettings() {
    const api = getExtApi();
    if (!api?.storage) {
      return { ...DEFAULT_SETTINGS };
    }

    try {
      if (api.storage.sync) {
        const synced = await api.storage.sync.get(STORAGE_KEY);
        if (synced && synced[STORAGE_KEY]) {
          return sanitizeSettings(synced[STORAGE_KEY]);
        }
      }
    } catch {
      // Fall through to storage.local
    }

    try {
      if (api.storage.local) {
        const local = await api.storage.local.get(STORAGE_KEY);
        if (local && local[STORAGE_KEY]) {
          return sanitizeSettings(local[STORAGE_KEY]);
        }
      }
    } catch {
      // Fall through to defaults
    }

    return { ...DEFAULT_SETTINGS };
  }

  async function saveSettings(nextSettings) {
    const clean = sanitizeSettings(nextSettings);
    const api = getExtApi();
    if (!api?.storage) {
      return clean;
    }

    let savedToSync = false;
    try {
      if (api.storage.sync) {
        await api.storage.sync.set({ [STORAGE_KEY]: clean });
        savedToSync = true;
      }
    } catch {
      savedToSync = false;
    }

    try {
      if (api.storage.local) {
        await api.storage.local.set({ [STORAGE_KEY]: clean });
      }
    } catch (err) {
      if (!savedToSync) {
        console.warn('[RowTuner] Failed to persist settings:', err);
      }
    }

    return clean;
  }

  function onSettingsChanged(callback) {
    const api = getExtApi();
    if (!api?.storage?.onChanged || typeof callback !== 'function') {
      return () => {};
    }

    const listener = (changes, areaName) => {
      if (areaName !== 'sync' && areaName !== 'local') return;
      if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY)) return;
      const nextVal = changes[STORAGE_KEY]?.newValue;
      callback(sanitizeSettings(nextVal));
    };

    api.storage.onChanged.addListener(listener);
    return () => api.storage.onChanged.removeListener(listener);
  }

  const exported = {
    STORAGE_KEY,
    DEFAULT_SETTINGS,
    sanitizeSettings,
    parseImportedJson,
    loadSettings,
    saveSettings,
    onSettingsChanged,
  };

  globalThis.RowTunerSettings = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
