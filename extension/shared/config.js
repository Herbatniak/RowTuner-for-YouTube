(() => {
  'use strict';

  const DONATE_URL = 'https://ko-fi.com/herbaciak';

  function getExtApi() {
    if (typeof globalThis.browser !== 'undefined' && globalThis.browser?.tabs) {
      return globalThis.browser;
    }
    if (typeof globalThis.chrome !== 'undefined' && globalThis.chrome?.tabs) {
      return globalThis.chrome;
    }
    return null;
  }

  async function openExternalUrl(url) {
    if (typeof url !== 'string' || !url.startsWith('https://')) {
      return false;
    }
    const api = getExtApi();
    try {
      if (api?.tabs?.create) {
        await api.tabs.create({ url });
        return true;
      }
    } catch {
      // Fallback to window.open below
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false;
  }

  const exported = {
    DONATE_URL,
    openExternalUrl,
  };

  globalThis.RowTunerConfig = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
