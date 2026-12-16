(() => {
  'use strict';

  function detectYouTubePage(pathname) {
    const path = typeof pathname === 'string' ? pathname.trim() : '';
    if (path === '' || path === '/' || path === '/index') {
      return 'home';
    }
    if (path === '/feed/subscriptions' || path.startsWith('/feed/subscriptions/')) {
      return 'subscriptions';
    }
    if (
      path.startsWith('/@') ||
      path.startsWith('/channel/') ||
      path.startsWith('/c/') ||
      path.startsWith('/user/') ||
      path === '/podcasts' ||
      path.startsWith('/podcasts/')
    ) {
      return 'channel';
    }
    return 'other';
  }

  function isChannelShortsPath(pathname) {
    const path = typeof pathname === 'string' ? pathname.trim() : '';
    return /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/shorts\/?$/i.test(path);
  }

  function shouldApplyOnPage(pageType, settings) {
    if (!settings || !settings.enabled) return false;
    if (pageType === 'home') return Boolean(settings.applyHome);
    if (pageType === 'subscriptions') return Boolean(settings.applySubscriptions);
    if (pageType === 'channel') return Boolean(settings.applyChannel);
    return false;
  }

  function computeSyncedShortsCount(effectiveVideos) {
    const v = Math.max(1, Math.min(12, Math.round(Number(effectiveVideos) || 5)));
    return Math.min(14, Math.max(3, Math.round(v * 1.5)));
  }

  function computeEffectiveColumns({
    containerWidth,
    videosPerRow,
    shortsPerRow,
    syncShortsWithVideos = false,
    forceExactColumns = false,
    compactLayout = false,
  }) {
    const targetVideos = Math.max(1, Math.min(12, Math.round(Number(videosPerRow) || 5)));
    const manualShorts = Math.max(2, Math.min(14, Math.round(Number(shortsPerRow) || 7)));

    // Guard against 0px / unmounted / hidden cached browse elements during SPA transitions
    const hasWidth = Number.isFinite(containerWidth) && containerWidth >= 200;

    let effectiveVideos = targetVideos;
    if (!forceExactColumns && hasWidth) {
      const videoGap = compactLayout ? 10 : 16;
      const minVideoWidth = compactLayout ? 125 : 140;
      const maxVideos = Math.max(1, Math.floor((containerWidth + videoGap) / (minVideoWidth + videoGap)));
      effectiveVideos = Math.max(1, Math.min(targetVideos, maxVideos));
    }

    const desiredShorts = syncShortsWithVideos
      ? computeSyncedShortsCount(effectiveVideos)
      : manualShorts;

    let effectiveShorts = desiredShorts;
    if (!forceExactColumns && hasWidth) {
      const shortsGap = compactLayout ? 10 : 16;
      const minShortsWidth = compactLayout ? 88 : 100;
      const maxShorts = Math.max(2, Math.floor((containerWidth + shortsGap) / (minShortsWidth + shortsGap)));
      effectiveShorts = Math.max(2, Math.min(desiredShorts, maxShorts));
    }

    return {
      effectiveVideos,
      effectiveShorts,
      clamped: effectiveVideos < targetVideos || effectiveShorts < desiredShorts,
    };
  }

  const exported = {
    detectYouTubePage,
    isChannelShortsPath,
    shouldApplyOnPage,
    computeSyncedShortsCount,
    computeEffectiveColumns,
  };

  globalThis.RowTunerGridMath = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
