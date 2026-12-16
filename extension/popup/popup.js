(() => {
  'use strict';

  const Config = globalThis.RowTunerConfig;
  const Settings = globalThis.RowTunerSettings;
  const GridMath = globalThis.RowTunerGridMath;
  const I18n = globalThis.RowTunerI18n;

  if (!Settings || !I18n) return;

  let state = { ...Settings.DEFAULT_SETTINGS };
  let settingsOpen = false;
  let saveTimer = null;
  let toastTimer = null;

  const els = {};

  function cacheElements() {
    els.enabled = document.getElementById('enabled');
    els.pausedBanner = document.getElementById('pausedBanner');
    els.donateBtn = document.getElementById('donateBtn');
    els.settingsDonateBtn = document.getElementById('settingsDonateBtn');
    els.settingsToggleBtn = document.getElementById('settingsToggleBtn');
    els.mainView = document.getElementById('mainView');
    els.settingsView = document.getElementById('settingsView');
    els.controlsContainer = document.getElementById('controlsContainer');
    els.videosPerRow = document.getElementById('videosPerRow');
    els.videosPerRowValue = document.getElementById('videosPerRowValue');
    els.syncShortsRow = document.getElementById('syncShortsRow');
    els.syncShortsWithVideos = document.getElementById('syncShortsWithVideos');
    els.shortsPerRow = document.getElementById('shortsPerRow');
    els.shortsPerRowValue = document.getElementById('shortsPerRowValue');
    els.shortsSliderGroup = document.getElementById('shortsSliderGroup');
    els.autoAdjustColumns = document.getElementById('autoAdjustColumns');
    els.hideAvatar = document.getElementById('hideAvatar');
    els.showFullTitle = document.getElementById('showFullTitle');
    els.compactLayout = document.getElementById('compactLayout');
    els.fontScale = document.getElementById('fontScale');
    els.fontScaleValue = document.getElementById('fontScaleValue');
    els.hideShorts = document.getElementById('hideShorts');
    els.hidePosts = document.getElementById('hidePosts');
    els.hidePlayables = document.getElementById('hidePlayables');
    els.applyHome = document.getElementById('applyHome');
    els.applySubscriptions = document.getElementById('applySubscriptions');
    els.applyChannel = document.getElementById('applyChannel');
    els.languageSelect = document.getElementById('languageSelect');
    els.exportBtn = document.getElementById('exportBtn');
    els.importBtn = document.getElementById('importBtn');
    els.importFileInput = document.getElementById('importFileInput');
    els.resetBtn = document.getElementById('resetBtn');
    els.toast = document.getElementById('toast');
  }

  function updateSliderFill(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const val = Number(input.value);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--pct', `${pct}%`);
  }

  function renderViewMode() {
    els.mainView.hidden = settingsOpen;
    els.settingsView.hidden = !settingsOpen;
    els.settingsToggleBtn.classList.toggle('is-active', settingsOpen);
    els.settingsToggleBtn.setAttribute('aria-pressed', String(settingsOpen));
  }

  function renderUI() {
    els.enabled.checked = state.enabled;
    els.pausedBanner.hidden = state.enabled;
    els.controlsContainer.classList.toggle('is-paused', !state.enabled);

    els.videosPerRow.value = String(state.videosPerRow);
    els.videosPerRowValue.textContent = String(state.videosPerRow);
    updateSliderFill(els.videosPerRow);

    const displayedShorts =
      state.syncShortsWithVideos && GridMath
        ? GridMath.computeSyncedShortsCount(state.videosPerRow)
        : state.shortsPerRow;
    els.syncShortsWithVideos.checked = state.syncShortsWithVideos;
    els.syncShortsRow.classList.toggle('is-dimmed', state.hideShorts);
    els.shortsPerRow.value = String(displayedShorts);
    els.shortsPerRowValue.textContent = String(displayedShorts);
    els.shortsPerRow.disabled = state.hideShorts || state.syncShortsWithVideos;
    updateSliderFill(els.shortsPerRow);
    els.shortsSliderGroup.classList.toggle('is-dimmed', state.hideShorts || state.syncShortsWithVideos);

    // Intuitive Auto-adjust switch is the logical inverse of forceExactColumns
    els.autoAdjustColumns.checked = !state.forceExactColumns;
    els.hideAvatar.checked = state.hideAvatar;
    els.showFullTitle.checked = state.showFullTitle;
    els.compactLayout.checked = state.compactLayout;

    els.fontScale.value = String(state.fontScale);
    els.fontScaleValue.textContent = `${state.fontScale}%`;
    updateSliderFill(els.fontScale);

    els.hideShorts.checked = state.hideShorts;
    els.hidePosts.checked = state.hidePosts;
    els.hidePlayables.checked = state.hidePlayables;

    els.applyHome.checked = state.applyHome;
    els.applySubscriptions.checked = state.applySubscriptions;
    els.applyChannel.checked = state.applyChannel;

    if (els.languageSelect) {
      els.languageSelect.value = state.language;
    }

    const resolvedLang = I18n.resolveLanguage(state.language);
    document.documentElement.lang = resolvedLang.replace('_', '-');
    I18n.applyTranslations(document, state.language);
    renderViewMode();
  }

  function showToast(key, isError = false) {
    const lang = I18n.resolveLanguage(state.language);
    els.toast.textContent = I18n.t(lang, key);
    els.toast.classList.toggle('is-error', isError);
    els.toast.hidden = false;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  async function flushSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    state = await Settings.saveSettings(state);
  }

  function scheduleSliderSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void Settings.saveSettings(state);
    }, 200);
  }

  async function updateImmediate(patch) {
    state = Settings.sanitizeSettings({ ...state, ...patch });
    renderUI();
    await flushSave();
  }

  function updateDebounced(patch) {
    state = Settings.sanitizeSettings({ ...state, ...patch });
    renderUI();
    scheduleSliderSave();
  }

  function exportJson() {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'rowtuner-settings.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('toastExported');
  }

  async function handleImportFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = Settings.parseImportedJson(text);
      if (!result.ok) {
        showToast('toastImportError', true);
        return;
      }
      state = await Settings.saveSettings(result.settings);
      renderUI();
      showToast('toastImported');
    } catch {
      showToast('toastImportError', true);
    }
  }

  function bindDonateLink(anchor) {
    if (!anchor || !Config?.DONATE_URL) return;
    anchor.href = Config.DONATE_URL;
    anchor.addEventListener('click', (event) => {
      event.preventDefault();
      void Config.openExternalUrl(Config.DONATE_URL);
    });
  }

  function bindEvents() {
    bindDonateLink(els.donateBtn);
    bindDonateLink(els.settingsDonateBtn);

    els.enabled.addEventListener('change', () => {
      void updateImmediate({ enabled: els.enabled.checked });
    });

    els.settingsToggleBtn.addEventListener('click', () => {
      settingsOpen = !settingsOpen;
      renderViewMode();
    });

    els.videosPerRow.addEventListener('input', () => {
      updateDebounced({ videosPerRow: Number(els.videosPerRow.value) });
    });
    els.videosPerRow.addEventListener('change', () => {
      void flushSave();
    });

    els.shortsPerRow.addEventListener('input', () => {
      updateDebounced({ shortsPerRow: Number(els.shortsPerRow.value) });
    });
    els.shortsPerRow.addEventListener('change', () => {
      void flushSave();
    });

    els.fontScale.addEventListener('input', () => {
      updateDebounced({ fontScale: Number(els.fontScale.value) });
    });
    els.fontScale.addEventListener('change', () => {
      void flushSave();
    });

    els.autoAdjustColumns.addEventListener('change', () => {
      void updateImmediate({ forceExactColumns: !els.autoAdjustColumns.checked });
    });

    els.languageSelect.addEventListener('change', () => {
      void updateImmediate({ language: els.languageSelect.value });
    });

    const booleanControls = [
      ['syncShortsWithVideos', els.syncShortsWithVideos],
      ['hideAvatar', els.hideAvatar],
      ['showFullTitle', els.showFullTitle],
      ['compactLayout', els.compactLayout],
      ['hideShorts', els.hideShorts],
      ['hidePosts', els.hidePosts],
      ['hidePlayables', els.hidePlayables],
      ['applyHome', els.applyHome],
      ['applySubscriptions', els.applySubscriptions],
      ['applyChannel', els.applyChannel],
    ];

    for (const [key, input] of booleanControls) {
      input.addEventListener('change', () => {
        void updateImmediate({ [key]: input.checked });
      });
    }

    els.exportBtn.addEventListener('click', exportJson);

    els.importBtn.addEventListener('click', () => {
      els.importFileInput.click();
    });

    els.importFileInput.addEventListener('change', (e) => {
      void handleImportFile(e);
    });

    els.resetBtn.addEventListener('click', () => {
      void (async () => {
        state = await Settings.saveSettings({ ...Settings.DEFAULT_SETTINGS });
        renderUI();
        showToast('toastReset');
      })();
    });

    window.addEventListener('pagehide', () => {
      if (saveTimer) {
        void flushSave();
      }
    });
  }

  async function init() {
    cacheElements();
    state = await Settings.loadSettings();
    renderUI();
    bindEvents();
  }

  document.addEventListener('DOMContentLoaded', () => {
    void init();
  });
})();
