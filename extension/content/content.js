(() => {
  'use strict';

  const Settings = globalThis.RowTunerSettings;
  const GridMath = globalThis.RowTunerGridMath;

  if (!Settings || !GridMath) return;

  let currentSettings = { ...Settings.DEFAULT_SETTINGS };
  let syncScheduled = false;
  let syncGeneration = 0;
  let observedContainer = null;
  let lastObservedWidth = 0;
  let resizeObserver = null;
  let mutationObserver = null;
  let lastScrollExpandRun = 0;
  let lastPathname = location.pathname;
  let autoLoadKey = '';
  let autoLoadAttempts = 0;
  let lastAutoLoadTs = 0;
  let adRecheckTimerA = null;
  let adRecheckTimerB = null;
  let expandRecheckTimer = null;
  let expandedThisSync = 0;
  let lastVideoExpandAt = 0;
  let lastUserInputAt = 0;
  let scrollLock = null;
  let isMutatingDom = false;
  let lastManagedPathname = '';
  let lastManagedContainer = null;
  let lastManagedBrowse = null;
  let lastManagedBrowseSubtype = null;
  let pendingTeardownStartedAt = 0;
  let pendingTeardownTimer = null;
  let pendingTeardownObserver = null;
  const inertTimers = new WeakMap();
  const expandingGuardTimers = new WeakMap();
  const shelfScrollTargets = new WeakMap();
  const mergedItemOrigins = new Map();

  const HTML_ATTRS = [
    'data-rt-active',
    'data-rt-page',
    'data-rt-channel-shorts',
    'data-rt-hide-avatar',
    'data-rt-full-title',
    'data-rt-font-scaled',
    'data-rt-compact',
    'data-rt-hide-shorts',
    'data-rt-hide-posts',
    'data-rt-hide-playables',
  ];

  const HTML_VARS = [
    '--rt-videos-per-row',
    '--rt-shorts-per-row',
    '--rt-font-scale',
  ];

  function getActiveBrowseGrid() {
    const grids = document.querySelectorAll('ytd-browse:not([hidden]) ytd-rich-grid-renderer');
    for (const grid of grids) {
      if (grid.offsetWidth > 0) {
        return grid;
      }
    }
    return null;
  }

  function getActiveGridContainer() {
    const grid = getActiveBrowseGrid();
    if (!grid) return null;
    const contents = grid.querySelector(':scope > #contents');
    if (contents && contents.offsetWidth > 0) {
      return contents;
    }
    return null;
  }

  function clearRootState() {
    const root = document.documentElement;
    for (const attr of HTML_ATTRS) {
      root.removeAttribute(attr);
    }
    for (const prop of HTML_VARS) {
      root.style.removeProperty(prop);
    }
  }

  const SPAN_TAGS = new Set([
    'YTD-RICH-SECTION-RENDERER',
    'YTD-CONTINUATION-ITEM-RENDERER',
    'YTD-GHOST-GRID-RENDERER',
    'YTD-MESSAGE-RENDERER',
  ]);

  function clearInlineGridElement(el) {
    if (!el) return;
    el.removeAttribute('data-rt-inline-grid');
    el.removeAttribute('data-rt-applied-cols');
    el.style.removeProperty('display');
    el.style.removeProperty('grid-template-columns');
    el.style.removeProperty('grid-auto-flow');
    el.style.removeProperty('column-gap');
    el.style.removeProperty('row-gap');
    el.style.removeProperty('align-items');
    el.style.removeProperty('justify-items');
    el.style.removeProperty('max-width');
  }

  function applyInlineGrid(container, cols) {
    // Safety invariant: NEVER apply grid styles to ytd-rich-grid-renderer itself (only its #contents child!)
    if (!container || container.id !== 'contents' || container.tagName === 'YTD-RICH-GRID-RENDERER') {
      return;
    }
    document.querySelectorAll('[data-rt-inline-grid]').forEach((el) => {
      if (el !== container) {
        clearInlineGridElement(el);
      }
    });
    const colsStr = String(cols);
    if (container.getAttribute('data-rt-applied-cols') !== colsStr || container.getAttribute('data-rt-inline-grid') !== 'true') {
      container.setAttribute('data-rt-inline-grid', 'true');
      container.setAttribute('data-rt-applied-cols', colsStr);
      container.style.setProperty('display', 'grid', 'important');
      container.style.setProperty('grid-template-columns', `repeat(${cols}, minmax(0, 1fr))`, 'important');
      container.style.setProperty('grid-auto-flow', 'dense', 'important');
      container.style.setProperty('column-gap', 'var(--rt-grid-gap, 16px)', 'important');
      container.style.setProperty('row-gap', 'var(--rt-row-gap, 28px)', 'important');
      container.style.setProperty('align-items', 'start', 'important');
      container.style.setProperty('justify-items', 'stretch', 'important');
      container.style.setProperty('max-width', 'none', 'important');
    }

    for (const child of container.children) {
      if ((SPAN_TAGS.has(child.tagName) || child.id === 'spinner') && child.getAttribute('data-rt-inline-span') !== 'true') {
        child.setAttribute('data-rt-inline-span', 'true');
        child.style.setProperty('grid-column', '1 / -1', 'important');
        child.style.setProperty('width', '100%', 'important');
        child.style.setProperty('max-width', 'none', 'important');
        child.style.setProperty('margin-left', '0', 'important');
        child.style.setProperty('margin-right', '0', 'important');
        if (child.tagName === 'YTD-RICH-SECTION-RENDERER') {
          const inner = child.querySelector(':scope > #content');
          if (inner && inner.getAttribute('data-rt-inline-section-content') !== 'true') {
            inner.setAttribute('data-rt-inline-section-content', 'true');
            inner.style.setProperty('width', '100%', 'important');
            inner.style.setProperty('max-width', 'none', 'important');
            inner.style.setProperty('margin-left', '0', 'important');
            inner.style.setProperty('margin-right', '0', 'important');
            inner.style.setProperty('padding-left', '0', 'important');
            inner.style.setProperty('padding-right', '0', 'important');
          }
        }
      }
    }
  }

  function clearInlineShelfGrid(el) {
    if (!el) return;
    el.removeAttribute('data-rt-inline-shelf-grid');
    el.removeAttribute('data-rt-shorts-scroll');
    el.removeAttribute('data-rt-shelf-sig');
    el.style.removeProperty('display');
    el.style.removeProperty('grid-template-columns');
    el.style.removeProperty('grid-auto-flow');
    el.style.removeProperty('grid-auto-columns');
    el.style.removeProperty('column-gap');
    el.style.removeProperty('row-gap');
    el.style.removeProperty('width');
    el.style.removeProperty('max-width');
    el.style.removeProperty('margin-left');
    el.style.removeProperty('margin-right');
    el.style.removeProperty('padding-left');
    el.style.removeProperty('padding-right');
    el.style.removeProperty('padding-bottom');
    el.style.removeProperty('overflow');
    el.style.removeProperty('overflow-x');
    el.style.removeProperty('overflow-y');
    el.style.removeProperty('scroll-behavior');
  }

  function temporarilyInert(el, durationMs = 220) {
    if (!el || typeof el !== 'object') return;
    const prevTimer = inertTimers.get(el);
    if (prevTimer) clearTimeout(prevTimer);
    el.inert = true;
    el.setAttribute('data-rt-inert-guard', 'true');
    const timer = setTimeout(() => {
      inertTimers.delete(el);
      if (el.isConnected) {
        el.inert = false;
        el.removeAttribute('data-rt-inert-guard');
      }
    }, durationMs);
    inertTimers.set(el, timer);
  }

  function applyInlineShelfGrid(gridEl, cols, rowGapVar = '--rt-grid-gap', scrollable = false) {
    if (!gridEl) return;
    const sig = `${cols}|${rowGapVar}|${scrollable ? '1' : '0'}`;
    if (gridEl.getAttribute('data-rt-shelf-sig') === sig) return;
    gridEl.setAttribute('data-rt-shelf-sig', sig);
    gridEl.setAttribute('data-rt-inline-shelf-grid', 'true');
    gridEl.style.setProperty('display', 'grid', 'important');
    gridEl.style.setProperty('column-gap', 'var(--rt-grid-gap, 16px)', 'important');
    gridEl.style.setProperty('width', '100%', 'important');
    gridEl.style.setProperty('max-width', 'none', 'important');
    gridEl.style.setProperty('margin-left', '0', 'important');
    gridEl.style.setProperty('margin-right', '0', 'important');
    gridEl.style.setProperty('padding-left', '0', 'important');
    gridEl.style.setProperty('padding-right', '0', 'important');

    if (scrollable) {
      gridEl.setAttribute('data-rt-shorts-scroll', 'true');
      gridEl.style.removeProperty('overflow');
      gridEl.style.setProperty('grid-template-columns', 'none', 'important');
      gridEl.style.setProperty('grid-auto-flow', 'column', 'important');
      gridEl.style.setProperty(
        'grid-auto-columns',
        `calc((100% - var(--rt-grid-gap, 16px) * ${Math.max(0, cols - 1)}) / ${Math.max(1, cols)})`,
        'important'
      );
      gridEl.style.setProperty('row-gap', '0', 'important');
      gridEl.style.setProperty('padding-bottom', '10px', 'important');
      gridEl.style.setProperty('overflow-x', 'auto', 'important');
      gridEl.style.setProperty('overflow-y', 'hidden', 'important');
      gridEl.style.setProperty('scroll-behavior', 'smooth', 'important');
    } else {
      gridEl.removeAttribute('data-rt-shorts-scroll');
      gridEl.style.removeProperty('grid-auto-flow');
      gridEl.style.removeProperty('grid-auto-columns');
      gridEl.style.removeProperty('overflow-x');
      gridEl.style.removeProperty('overflow-y');
      gridEl.style.removeProperty('padding-bottom');
      gridEl.style.removeProperty('scroll-behavior');
      gridEl.style.setProperty('grid-template-columns', `repeat(${cols}, minmax(0, 1fr))`, 'important');
      gridEl.style.setProperty('row-gap', `var(${rowGapVar}, 16px)`, 'important');
      gridEl.style.setProperty('overflow', 'visible', 'important');
    }
  }

  function updateScrollButtonVisibility(shelf, gridEl) {
    const prev = shelf.querySelector(':scope > .rt-scroll-prev');
    const next = shelf.querySelector(':scope > .rt-scroll-next');
    if (!prev || !next || !gridEl) return;
    prev.hidden = gridEl.scrollLeft <= 4;
    next.hidden = gridEl.scrollLeft + gridEl.clientWidth >= gridEl.scrollWidth - 4;
  }

  function syncScrollButtons(shelf, gridEl, scrollable) {
    if (!scrollable || !gridEl) {
      isMutatingDom = true;
      try {
        shelf.querySelectorAll(':scope > .rt-scroll-btn').forEach((btn) => btn.remove());
        shelf.removeAttribute('data-rt-scroll-host');
      } finally {
        isMutatingDom = false;
      }
      return;
    }

    shelf.setAttribute('data-rt-scroll-host', 'true');
    shelfScrollTargets.set(shelf, gridEl);
    let prev = shelf.querySelector(':scope > .rt-scroll-prev');
    let next = shelf.querySelector(':scope > .rt-scroll-next');

    if (!prev || !next) {
      isMutatingDom = true;
      try {
        if (!prev) {
          prev = document.createElement('button');
          prev.type = 'button';
          prev.className = 'rt-scroll-btn rt-scroll-prev';
          prev.setAttribute('aria-label', 'Scroll shelf left');
          prev.textContent = '\u2039';
          prev.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const target = shelfScrollTargets.get(shelf);
            if (!target) return;
            const step = Math.max(200, Math.round(target.clientWidth * 0.8));
            target.scrollBy({ left: -step, behavior: 'smooth' });
          });
          shelf.appendChild(prev);
        }
        if (!next) {
          next = document.createElement('button');
          next.type = 'button';
          next.className = 'rt-scroll-btn rt-scroll-next';
          next.setAttribute('aria-label', 'Scroll shelf right');
          next.textContent = '\u203A';
          next.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const target = shelfScrollTargets.get(shelf);
            if (!target) return;
            const step = Math.max(200, Math.round(target.clientWidth * 0.8));
            target.scrollBy({ left: step, behavior: 'smooth' });
          });
          shelf.appendChild(next);
        }
      } finally {
        isMutatingDom = false;
      }
    }

    if (gridEl.getAttribute('data-rt-scroll-bound') !== 'true') {
      gridEl.setAttribute('data-rt-scroll-bound', 'true');
      gridEl.addEventListener(
        'scroll',
        () => {
          updateScrollButtonVisibility(shelf, gridEl);
        },
        { passive: true }
      );
      // Smooth Shift+wheel horizontal scrolling on Windows (without ever trapping normal vertical scroll!)
      gridEl.addEventListener(
        'wheel',
        (e) => {
          if (e.shiftKey && Math.abs(e.deltaY) > 0 && gridEl.scrollWidth > gridEl.clientWidth + 2) {
            e.preventDefault();
            gridEl.scrollBy({ left: e.deltaY * 1.4, behavior: 'auto' });
          }
        },
        { passive: false }
      );
    }

    updateScrollButtonVisibility(shelf, gridEl);
  }

  function resetSectionContentMargins(shelf) {
    const parentSectionContent = shelf.closest('ytd-rich-section-renderer')?.querySelector(':scope > #content');
    if (parentSectionContent) {
      parentSectionContent.setAttribute('data-rt-inline-section-content', 'true');
      parentSectionContent.style.setProperty('width', '100%', 'important');
      parentSectionContent.style.setProperty('max-width', 'none', 'important');
      parentSectionContent.style.setProperty('margin-left', '0', 'important');
      parentSectionContent.style.setProperty('margin-right', '0', 'important');
      parentSectionContent.style.setProperty('padding-left', '0', 'important');
      parentSectionContent.style.setProperty('padding-right', '0', 'important');
    }
  }

  function clearGridAnnotations() {
    isMutatingDom = true;
    try {
      for (const [item, origParent] of mergedItemOrigins.entries()) {
        if (origParent && origParent.isConnected && item.isConnected) {
          origParent.appendChild(item);
        }
        item.removeAttribute('data-rt-merged-short');
      }
      mergedItemOrigins.clear();
      document.querySelectorAll('[data-rt-merged-empty]').forEach((el) => {
        el.removeAttribute('data-rt-merged-empty');
      });
      document.querySelectorAll('.rt-scroll-btn').forEach((btn) => btn.remove());
      document.querySelectorAll('[data-rt-scroll-host]').forEach((el) => {
        el.removeAttribute('data-rt-scroll-host');
      });
      document.querySelectorAll('[data-rt-inert-guard]').forEach((el) => {
        const t = inertTimers.get(el);
        if (t) clearTimeout(t);
        inertTimers.delete(el);
        el.inert = false;
        el.removeAttribute('data-rt-inert-guard');
      });
      document.querySelectorAll('[data-rt-flattened-row]').forEach((el) => {
        el.removeAttribute('data-rt-flattened-row');
        el.style.removeProperty('display');
      });
      document.querySelectorAll('[data-rt-shelf-item]').forEach((el) => {
        el.removeAttribute('data-rt-shelf-item');
      });
      document.querySelectorAll('[data-rt-auto-expanded], [data-rt-auto-expand-tries], [data-rt-expand-ts], [data-rt-expanding-until], [data-rt-expanding-active], [data-rt-expand-base-count], [data-rt-expanded-by-rt], [data-rt-queued-expand]').forEach((el) => {
        const gt = expandingGuardTimers.get(el);
        if (gt) clearTimeout(gt);
        expandingGuardTimers.delete(el);
        el.removeAttribute('data-rt-auto-expanded');
        el.removeAttribute('data-rt-auto-expand-tries');
        el.removeAttribute('data-rt-expand-ts');
        el.removeAttribute('data-rt-expanding-until');
        el.removeAttribute('data-rt-expanding-active');
        el.removeAttribute('data-rt-expand-base-count');
        el.removeAttribute('data-rt-expanded-by-rt');
        el.removeAttribute('data-rt-queued-expand');
      });
      document.querySelectorAll('[data-rt-hide-shelf-toggle]').forEach((el) => {
        el.removeAttribute('data-rt-hide-shelf-toggle');
      });
      document.querySelectorAll('[data-rt-shelf-footer]').forEach((el) => {
        el.removeAttribute('data-rt-shelf-footer');
      });
    } finally {
      isMutatingDom = false;
    }

    document.querySelectorAll('[data-rt-inline-grid]').forEach((el) => {
      clearInlineGridElement(el);
    });
    document.querySelectorAll('[data-rt-inline-span]').forEach((el) => {
      el.removeAttribute('data-rt-inline-span');
      el.style.removeProperty('grid-column');
      el.style.removeProperty('width');
      el.style.removeProperty('max-width');
      el.style.removeProperty('margin-left');
      el.style.removeProperty('margin-right');
    });
    document.querySelectorAll('[data-rt-inline-section-content]').forEach((el) => {
      el.removeAttribute('data-rt-inline-section-content');
      el.style.removeProperty('width');
      el.style.removeProperty('max-width');
      el.style.removeProperty('margin-left');
      el.style.removeProperty('margin-right');
      el.style.removeProperty('padding-left');
      el.style.removeProperty('padding-right');
    });
    document.querySelectorAll('[data-rt-inline-shelf-grid]').forEach((el) => {
      clearInlineShelfGrid(el);
    });
    document.querySelectorAll('[data-rt-video-shelf]').forEach((el) => {
      el.removeAttribute('data-rt-video-shelf');
    });
    document.querySelectorAll('[data-rt-video-grid]').forEach((el) => {
      el.removeAttribute('data-rt-video-grid');
    });
    document.querySelectorAll('[data-rt-video-container]').forEach((el) => {
      el.removeAttribute('data-rt-video-container');
    });
    document.querySelectorAll('[data-rt-video-vis]').forEach((el) => {
      el.removeAttribute('data-rt-video-vis');
    });
    document.querySelectorAll('[data-rt-unhidden]').forEach((el) => {
      el.removeAttribute('data-rt-unhidden');
      el.setAttribute('hidden', '');
    });
    document.querySelectorAll('[data-rt-unhidden-style]').forEach((el) => {
      el.removeAttribute('data-rt-unhidden-style');
      el.style.display = 'none';
    });
    document.querySelectorAll('[data-rt-empty-slot]').forEach((el) => {
      el.removeAttribute('data-rt-empty-slot');
    });
    document.querySelectorAll('[data-rt-shorts-vis]').forEach((el) => {
      el.removeAttribute('data-rt-shorts-vis');
    });
    document.querySelectorAll('[data-rt-shorts-grid]').forEach((el) => {
      el.removeAttribute('data-rt-shorts-grid');
      el.style.removeProperty('--rt-shelf-shorts-cols');
    });
    document.querySelectorAll('[data-rt-shorts-container]').forEach((el) => {
      el.removeAttribute('data-rt-shorts-container');
    });
    document.querySelectorAll('[data-rt-shorts-shelf]').forEach((el) => {
      el.removeAttribute('data-rt-shorts-shelf');
      el.style.removeProperty('--rt-shelf-shorts-cols');
    });
    document.querySelectorAll('ytd-rich-shelf-renderer[is-shorts]').forEach((el) => {
      el.style.removeProperty('--rt-shelf-shorts-cols');
    });
    document.querySelectorAll('[data-rt-shelf]').forEach((el) => {
      el.removeAttribute('data-rt-shelf');
    });
  }

  function applyRootState(pageType, isChannelShorts, active, effectiveVideos, effectiveShorts) {
    const root = document.documentElement;

    if (!active) {
      clearRootState();
      return;
    }

    root.setAttribute('data-rt-active', 'true');
    root.setAttribute('data-rt-page', pageType);
    if (isChannelShorts) {
      root.setAttribute('data-rt-channel-shorts', 'true');
    } else {
      root.removeAttribute('data-rt-channel-shorts');
    }
    root.style.setProperty('--rt-videos-per-row', String(effectiveVideos));
    root.style.setProperty('--rt-shorts-per-row', String(effectiveShorts));

    if (currentSettings.hideAvatar) {
      root.setAttribute('data-rt-hide-avatar', 'true');
    } else {
      root.removeAttribute('data-rt-hide-avatar');
    }

    if (currentSettings.showFullTitle) {
      root.setAttribute('data-rt-full-title', 'true');
    } else {
      root.removeAttribute('data-rt-full-title');
    }

    if (currentSettings.fontScale !== 100) {
      root.setAttribute('data-rt-font-scaled', 'true');
      root.style.setProperty('--rt-font-scale', String(currentSettings.fontScale / 100));
    } else {
      root.removeAttribute('data-rt-font-scaled');
      root.style.removeProperty('--rt-font-scale');
    }

    if (currentSettings.compactLayout) {
      root.setAttribute('data-rt-compact', 'true');
    } else {
      root.removeAttribute('data-rt-compact');
    }

    if (currentSettings.hideShorts) {
      root.setAttribute('data-rt-hide-shorts', 'true');
    } else {
      root.removeAttribute('data-rt-hide-shorts');
    }

    if (currentSettings.hidePosts) {
      root.setAttribute('data-rt-hide-posts', 'true');
    } else {
      root.removeAttribute('data-rt-hide-posts');
    }

    if (currentSettings.hidePlayables) {
      root.setAttribute('data-rt-hide-playables', 'true');
    } else {
      root.removeAttribute('data-rt-hide-playables');
    }
  }

  function classifySection(section) {
    if (
      section.querySelector(
        'ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2'
      )
    ) {
      return 'shorts';
    }
    if (section.querySelector('ytd-backstage-post-thread-renderer, ytd-post-renderer, ytd-rich-item-renderer[is-post]')) {
      return 'posts';
    }
    if (
      section.querySelector(
        'ytd-mini-game-card-view-model, ytd-game-card-view-model, ytd-rich-item-renderer[is-game-card], ytd-rich-item-renderer[is-mini-game-card], a[href^="/playables"]'
      )
    ) {
      return 'playables';
    }
    return null;
  }

  const COLLAPSE_LABEL_RE =
    /^(show less|pokaż mniej|mostrar menos|weniger anzeigen|afficher moins|一部を表示|간략히 보기)$/i;

  function isCollapseButton(shelf, btn) {
    if (!btn) return false;
    if (btn.getAttribute('aria-expanded') === 'true') return true;
    if (btn.closest('#less-button, #show-less-button, .less-button, [class*="ShowLess"], [class*="show-less"]')) {
      return true;
    }
    if (shelf && shelf.tagName === 'YTD-RICH-SHELF-RENDERER') {
      const containers = Array.from(shelf.querySelectorAll(':scope > #dismissible > .button-container'));
      if (containers.length >= 2) {
        const idx = containers.findIndex((c) => c.contains(btn));
        if (idx >= 1) return true;
      }
    }
    const label = (btn.textContent || '').trim();
    if (label && COLLAPSE_LABEL_RE.test(label)) return true;
    return false;
  }

  function isShelfExpanded(shelfEl) {
    if (!shelfEl) return false;
    if (shelfEl.hasAttribute('is-expanded')) return true;
    if (shelfEl.querySelector('#less-button:not([hidden]), #show-less-button:not([hidden])')) return true;
    if (shelfEl.tagName === 'YTD-RICH-SHELF-RENDERER') {
      const containers = Array.from(shelfEl.querySelectorAll(':scope > #dismissible > .button-container'));
      if (containers.length >= 2) {
        const moreDisp = getComputedStyle(containers[0]).display;
        const lessDisp = getComputedStyle(containers[1]).display;
        if (moreDisp === 'none' && lessDisp !== 'none') return true;
      }
    }
    const moreBtn = shelfEl.querySelector('#more-button, .ytGridShelfViewModelGridShelfShowMoreButton');
    if (moreBtn && moreBtn.getAttribute('aria-expanded') === 'true') return true;
    return false;
  }

  /**
   * Safety invariant: NEVER classify a real video card as an empty slot.
   * When AdBlock is ON and hides an inner ad element (display:none / 0px height),
   * returns true so CSS Grid does not leave a blank hole.
   * When AdBlock is OFF and the ad is visibly rendered (>10px height), returns false
   * so the ad card sits neatly in the grid.
   */
  function isBlockedOrEmptyAdSlot(item) {
    if (item.hasAttribute('hidden')) return false; // native [hidden] already hides it

    // If an adblocker hid the direct inner child inside #content (e.g. sponsored lockup), collapse outer slot
    const innerContentChild = item.querySelector(':scope > #content > *');
    if (innerContentChild && getComputedStyle(innerContentChild).display === 'none') {
      return true;
    }

    // Real visible video or Short card — NEVER hide unless an adblocker collapsed it to 0px
    const mediaEl = item.querySelector(
      'ytd-rich-grid-media, yt-lockup-view-model, ytd-grid-video-renderer, ytd-rich-grid-slim-media, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, a#thumbnail, a[href*="/watch"], a[href*="/shorts/"]'
    );
    if (mediaEl) {
      const mediaStyle = getComputedStyle(mediaEl);
      if (mediaStyle.display === 'none' || mediaStyle.visibility === 'hidden') {
        return true;
      }
      if (item.getAttribute('data-rt-empty-slot') === 'true') {
        // Keep collapsed if every inner child of mediaEl is hidden by an adblocker
        const kids = Array.from(mediaEl.children);
        if (kids.length > 0 && kids.every((k) => getComputedStyle(k).display === 'none')) {
          return true;
        }
        return false;
      }
      if (item.parentElement && item.parentElement.offsetWidth > 0) {
        const itemRect = item.getBoundingClientRect();
        const mediaRect = mediaEl.getBoundingClientRect();
        if (itemRect.height <= 4 && mediaRect.height <= 4) {
          return true;
        }
      }
      return false;
    }

    const adEl = item.querySelector(
      'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-display-ad-renderer, ytd-promoted-sparkles-web-renderer, ad-slot-renderer'
    );
    if (adEl) {
      const style = getComputedStyle(adEl);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return true;
      }
      if (adEl.children.length === 0 && adEl.textContent.trim().length === 0) {
        return true;
      }
      // If item was previously collapsed, allow un-collapsing once ad content arrives so layout can measure it
      if (item.getAttribute('data-rt-empty-slot') === 'true') {
        return false;
      }
      const rect = adEl.getBoundingClientRect();
      return rect.height <= 10 || rect.width <= 10;
    }

    const contentBox = item.querySelector(':scope > #content');
    if (contentBox && contentBox.children.length === 0) {
      return true;
    }

    if (item.getAttribute('data-rt-empty-slot') !== 'true' && item.parentElement && item.parentElement.offsetWidth > 0) {
      const itemRect = item.getBoundingClientRect();
      if (itemRect.height <= 4) {
        return true;
      }
    }

    return false;
  }

  async function processBatched(items, gen, fn) {
    const BATCH = 20;
    for (let i = 0; i < items.length; i += BATCH) {
      if (gen !== syncGeneration) return;
      const batch = items.slice(i, i + BATCH);
      if (i === 0) {
        for (const item of batch) {
          fn(item);
        }
        continue;
      }
      await new Promise((resolve) => {
        requestAnimationFrame(() => {
          if (gen === syncGeneration) {
            for (const item of batch) {
              fn(item);
            }
          }
          resolve();
        });
      });
      if (typeof globalThis.scheduler !== 'undefined' && typeof globalThis.scheduler.yield === 'function') {
        await globalThis.scheduler.yield();
      }
    }
  }

  function isPopulatedShortItem(el) {
    if (el.querySelector('a[href*="/shorts/"]')) return true;
    const lockup = el.querySelector(
      'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-rich-grid-slim-media'
    );
    if (lockup) {
      return lockup.children.length > 0 || lockup.textContent.trim().length > 0;
    }
    if (el.hasAttribute('is-slim-media') && el.textContent.trim().length > 0) {
      return true;
    }
    return false;
  }

  const SHOW_MORE_BTN_SELECTOR = [
    '#more-button button',
    '#more-button tp-yt-paper-button',
    '#show-more-button button',
    '#show-more-button tp-yt-paper-button',
    'ytd-button-renderer#more-button button',
    '.ytGridShelfViewModelGridShelfShowMoreButton button',
    '.ytGridShelfViewModelShowMoreButton button',
    '.yt-grid-shelf-view-model__show-more-button button',
    '[class*="ShowMore"] button',
    '[class*="show-more"] button',
    'yt-button-view-model.ytd-rich-shelf-renderer button',
    'grid-shelf-view-model button-view-model button',
    'grid-shelf-view-model yt-button-view-model button',
    'yt-grid-shelf-view-model button-view-model button',
    'yt-shelf-view-model button-view-model button',
  ].join(', ');

  const EXCLUDED_FOOTER_ANCESTORS = [
    'ytd-rich-item-renderer',
    'yt-lockup-view-model',
    'ytd-rich-grid-media',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    '.ytGridShelfViewModelGridShelfItem',
    '.ytGridShelfViewModelGridShelfItemV2',
    '.ytGridShelfViewModelLockupItem',
    '[data-rt-shelf-item="true"]',
    '#rich-shelf-header',
    '#shelf-header',
    '#header',
    '#title-container',
    '#menu',
    'yt-shelf-header-layout',
    'ytd-menu-renderer',
  ].join(', ');

  function findAllShelfFooterButtons(shelf, gridEl) {
    const scope = shelf.closest('ytd-rich-section-renderer') || shelf;
    const gridRect = gridEl ? gridEl.getBoundingClientRect() : null;
    // Measure actual card bottom so even if gridEl wraps a footer button, we still detect buttons below cards!
    let cardsBottom = 0;
    const cards = shelf.querySelectorAll('ytd-rich-item-renderer, [data-rt-shelf-item="true"], yt-lockup-view-model');
    for (const card of cards) {
      const cr = card.getBoundingClientRect();
      if (cr.height > 20 && cr.bottom > cardsBottom) {
        cardsBottom = cr.bottom;
      }
    }
    const candidates = scope.querySelectorAll('button, tp-yt-paper-button, [role="button"]');
    const matched = [];
    for (const btn of candidates) {
      if (btn.classList.contains('rt-scroll-btn')) continue;
      if (btn.tagName === 'A' || btn.hasAttribute('href') || btn.closest('a[href]')) continue;
      if (btn.closest(EXCLUDED_FOOTER_ANCESTORS)) continue;
      if (btn.getAttribute('aria-haspopup') === 'true') continue;
      if (btn.hasAttribute('hidden') || btn.closest('[hidden]')) continue;
      const isMarkedFooter = Boolean(btn.closest('[data-rt-shelf-footer="true"]'));
      const rect = btn.getBoundingClientRect();
      if (!isMarkedFooter && (rect.width < 40 || rect.height < 16)) continue;
      const matchesKnown = btn.matches(SHOW_MORE_BTN_SELECTOR);
      const isBelowGrid = Boolean(gridRect && gridRect.height > 0 && rect.top >= gridRect.bottom - 24);
      const isBelowCards = Boolean(cardsBottom > 0 && rect.top >= cardsBottom - 24);
      if (gridEl && gridEl.contains(btn) && !isMarkedFooter && !matchesKnown && !isBelowCards) continue;
      if (isMarkedFooter || matchesKnown || isBelowGrid || isBelowCards) {
        matched.push(btn);
      }
    }
    return matched;
  }

  function findShelfExpandButton(shelf, gridEl) {
    const btns = findAllShelfFooterButtons(shelf, gridEl);
    for (const btn of btns) {
      if (isCollapseButton(shelf, btn)) continue;
      if (getComputedStyle(btn).display === 'none') continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 16) continue;
      return btn;
    }
    return null;
  }

  function setShelfToggleHidden(shelf, gridEl, hide) {
    const section = shelf.closest('ytd-rich-section-renderer');
    if (hide) {
      markShelfFooterWrapper(shelf, gridEl);
      shelf.setAttribute('data-rt-hide-shelf-toggle', 'true');
      if (section) section.setAttribute('data-rt-hide-shelf-toggle', 'true');
    } else {
      shelf.removeAttribute('data-rt-hide-shelf-toggle');
      if (section) section.removeAttribute('data-rt-hide-shelf-toggle');
    }
  }

  function markShelfFooterWrapper(shelf, gridEl) {
    const btns = findAllShelfFooterButtons(shelf, gridEl);
    for (const btn of btns) {
      let wrapper = btn;
      while (wrapper.parentElement) {
        const parent = wrapper.parentElement;
        if (
          parent === shelf ||
          parent.id === 'dismissible' ||
          parent.tagName === 'YTD-RICH-SHELF-RENDERER' ||
          parent.tagName === 'GRID-SHELF-VIEW-MODEL' ||
          parent.tagName === 'YTD-RICH-SECTION-RENDERER'
        ) {
          break;
        }
        if (gridEl && (parent === gridEl || parent.contains(gridEl))) {
          break;
        }
        wrapper = parent;
      }
      if (wrapper && wrapper !== shelf && (!gridEl || !wrapper.contains(gridEl))) {
        wrapper.setAttribute('data-rt-shelf-footer', 'true');
      }
    }
  }

  function clearScrollLock() {
    scrollLock = null;
  }

  function activateScrollLock(shelf, x, y) {
    scrollLock = { x, y, until: Date.now() + 280 };
    const enforce = () => {
      if (!scrollLock || Date.now() >= scrollLock.until) {
        scrollLock = null;
        return;
      }
      if (shelf && document.activeElement && shelf.contains(document.activeElement)) {
        if (typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
      }
      if (Math.abs(window.scrollY - scrollLock.y) > 2 || Math.abs(window.scrollX - scrollLock.x) > 2) {
        window.scrollTo(scrollLock.x, scrollLock.y);
      }
    };
    requestAnimationFrame(() => {
      enforce();
      requestAnimationFrame(enforce);
    });
    setTimeout(enforce, 100);
    setTimeout(enforce, 220);
  }

  function setShelfQueuedExpand(shelf, gridEl, queued) {
    const section = shelf.closest('ytd-rich-section-renderer');
    if (queued) {
      markShelfFooterWrapper(shelf, gridEl);
      if (shelf.getAttribute('data-rt-queued-expand') !== 'true') {
        shelf.setAttribute('data-rt-queued-expand', 'true');
      }
      if (section && section.getAttribute('data-rt-queued-expand') !== 'true') {
        section.setAttribute('data-rt-queued-expand', 'true');
      }
    } else {
      shelf.removeAttribute('data-rt-queued-expand');
      if (section) section.removeAttribute('data-rt-queued-expand');
    }
  }

  function resetStaleShelfExpandState(root) {
    const scope = root || document;
    scope
      .querySelectorAll(
        '[data-rt-auto-expanded], [data-rt-auto-expand-tries], [data-rt-expand-ts], [data-rt-expanding-until], [data-rt-expand-base-count], [data-rt-expanded-by-rt], [data-rt-queued-expand]'
      )
      .forEach((el) => {
        el.removeAttribute('data-rt-auto-expanded');
        el.removeAttribute('data-rt-auto-expand-tries');
        el.removeAttribute('data-rt-expand-ts');
        el.removeAttribute('data-rt-expanding-until');
        el.removeAttribute('data-rt-expand-base-count');
        el.removeAttribute('data-rt-expanded-by-rt');
        el.removeAttribute('data-rt-queued-expand');
      });
  }

  function tryAutoExpandShelf(shelf, gridEl, populatedCount, desiredCols, requireNearViewport = false, rowGapVar = '--rt-grid-gap') {
    let baseCountAttr = shelf.getAttribute('data-rt-expand-base-count');
    const alreadyExpandedDom = isShelfExpanded(shelf);
    const btn = findShelfExpandButton(shelf, gridEl);

    // If Polymer recycled this shelf back to its collapsed initial count (e.g. 3 items) with a
    // brand-new "Show more" button visible, clear stale expand flags so it expands without F5!
    if (
      !alreadyExpandedDom &&
      btn &&
      baseCountAttr !== null &&
      populatedCount <= Number(baseCountAttr) &&
      shelf.getAttribute('data-rt-expanded-by-rt') === 'true'
    ) {
      shelf.removeAttribute('data-rt-expanded-by-rt');
      shelf.removeAttribute('data-rt-auto-expanded');
      shelf.removeAttribute('data-rt-auto-expand-tries');
      shelf.removeAttribute('data-rt-expand-base-count');
      baseCountAttr = null;
    }

    if (baseCountAttr !== null && populatedCount > Number(baseCountAttr)) {
      // A previous expand click already succeeded (e.g. 3 -> 4 at 5 cols): NEVER click again
      // (otherwise we could click "Show less" and collapse the shelf back to 3!).
      setShelfQueuedExpand(shelf, gridEl, false);
      shelf.setAttribute('data-rt-expanded-by-rt', 'true');
      shelf.setAttribute('data-rt-auto-expanded', 'true');
      return false;
    }
    if (alreadyExpandedDom) {
      setShelfQueuedExpand(shelf, gridEl, false);
      shelf.setAttribute('data-rt-expanded-by-rt', 'true');
      shelf.setAttribute('data-rt-auto-expanded', 'true');
      return false;
    }

    const tries = Number(shelf.getAttribute('data-rt-auto-expand-tries') || '0');
    if (tries >= 5) {
      // Graceful fallback: reveal button again if all 5 attempts failed
      setShelfQueuedExpand(shelf, gridEl, false);
      return false;
    }
    if (!btn) {
      setShelfQueuedExpand(shelf, gridEl, false);
      return false;
    }

    // Hide the "Show more" button using opacity: 0 ONLY (preserving full 360x40px layout,
    // display, and pointer-events so Polymer/Wiz click handlers NEVER break!) while queued
    // — prevents the pill from flashing during fast scrolling!
    setShelfQueuedExpand(shelf, gridEl, true);

    const lastTs = Number(shelf.getAttribute('data-rt-expand-ts') || '0');
    const retryCooldown = tries === 1 ? 500 : 1200;
    if (tries >= 1 && Date.now() - lastTs < retryCooldown) return false;

    if (requireNearViewport) {
      const hasScrolled = window.scrollY > 40;
      const maxPerSync = hasScrolled ? 4 : 2;
      const expandCooldown = hasScrolled ? 90 : 280;
      // At scrollY === 0, only expand shelves already in view (fast initial load).
      // Once scrolling, safe +450px below-the-fold lookahead (0px drift thanks to scroll-guard.js
      // blocking both scrollIntoView and .focus() in MAIN world!).
      const bottomLookahead = hasScrolled ? window.innerHeight + 450 : window.innerHeight - 40;
      if (!hasScrolled && Date.now() - lastUserInputAt < 200) return false;
      if (expandedThisSync >= maxPerSync) {
        if (!expandRecheckTimer) {
          expandRecheckTimer = setTimeout(() => {
            expandRecheckTimer = null;
            scheduleSync(false);
          }, 160);
        }
        return false;
      }
      if (expandedThisSync === 0 && Date.now() - lastVideoExpandAt < expandCooldown) return false;
      const rect = shelf.getBoundingClientRect();
      if (rect.height < 180 || rect.top > bottomLookahead || rect.bottom < 40) {
        return false;
      }
    }

    const savedX = window.scrollX;
    const savedY = window.scrollY;

    // PRE-LOCK horizontal 1-row layout & mark footer wrappers BEFORE clicking,
    // keeping the button's display/height/pointer-events completely intact during click dispatch!
    applyInlineShelfGrid(gridEl, desiredCols, rowGapVar, true);
    markShelfFooterWrapper(shelf, gridEl);
    if (baseCountAttr === null) {
      shelf.setAttribute('data-rt-expand-base-count', String(populatedCount));
    }
    shelf.setAttribute('data-rt-expanding-until', String(Date.now() + 1050));
    const prevGuard = expandingGuardTimers.get(shelf);
    if (prevGuard) clearTimeout(prevGuard);
    shelf.setAttribute('data-rt-expanding-active', 'true');
    expandingGuardTimers.set(
      shelf,
      setTimeout(() => {
        expandingGuardTimers.delete(shelf);
        if (shelf.isConnected) {
          shelf.removeAttribute('data-rt-expanding-active');
        }
      }, 1200)
    );

    const nextTries = tries + 1;
    shelf.setAttribute('data-rt-auto-expand-tries', String(nextTries));
    shelf.setAttribute('data-rt-expand-ts', String(Date.now()));
    if (nextTries >= 5) {
      shelf.setAttribute('data-rt-auto-expanded', 'true');
    }

    // Pre-inert EVERY potential synchronous Polymer focus target (#contents, header, and the
    // hidden "Show less" button container that Polymer unhides & focuses inside onMoreButtonTap_!)
    // BEFORE dispatching the click, while keeping `btn` itself 100% live and non-inert!
    if (gridEl && !gridEl.contains(btn)) {
      temporarilyInert(gridEl, 400);
    }
    shelf
      .querySelectorAll(
        '#rich-shelf-header, #shelf-header, yt-shelf-header-layout, #less-button, #show-less-button, .less-button, .button-container'
      )
      .forEach((el) => {
        if (!el.contains(btn)) {
          temporarilyInert(el, 400);
        }
      });

    // Only activate scrollLock when user has not recently scrolled (never fight wheel/scrollbar!)
    if (Date.now() - lastUserInputAt > 500) {
      activateScrollLock(shelf, savedX, savedY);
    }

    // ALWAYS use non-focusing MouseEvent('click') — NEVER native btn.click(), which triggers Chrome focus-scroll!
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window }));

    if (document.activeElement && shelf.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    // Immediately hide the footer toggle AND make the entire shelf inert for async focus callbacks
    setShelfToggleHidden(shelf, gridEl, true);
    temporarilyInert(shelf, 400);
    const scope = shelf.closest('ytd-rich-section-renderer');
    if (scope && scope !== shelf) {
      scope.querySelectorAll('[data-rt-shelf-footer="true"]').forEach((footerWrapper) => {
        temporarilyInert(footerWrapper, 400);
      });
    }

    if (Math.abs(window.scrollY - savedY) > 2 || Math.abs(window.scrollX - savedX) > 2) {
      window.scrollTo(savedX, savedY);
    }

    if (requireNearViewport) {
      lastVideoExpandAt = Date.now();
    }
    expandedThisSync += 1;
    if (expandRecheckTimer) clearTimeout(expandRecheckTimer);
    expandRecheckTimer = setTimeout(() => {
      expandRecheckTimer = null;
      scheduleSync(false);
    }, 380);
    // Secondary check in case YouTube was still hydrating the shelf when Try #1 fired
    setTimeout(() => {
      if (shelf.isConnected && shelf.getAttribute('data-rt-expanded-by-rt') !== 'true') {
        scheduleSync(false);
      }
    }, nextTries === 1 ? 560 : 1280);
    return true;
  }

  async function applyVideoShelfLayout(shelf, gridEl, items, effectiveVideos, gen) {
    const populatedItems = [];
    const nonVideoItems = [];
    for (const item of items) {
      if (item.matches(VIDEO_CARD_SELECTOR) || item.querySelector(VIDEO_CARD_SELECTOR)) {
        populatedItems.push(item);
      } else {
        nonVideoItems.push(item);
      }
    }

    tryAutoExpandShelf(shelf, gridEl, populatedItems.length, effectiveVideos, true, '--rt-row-gap');

    await processBatched(populatedItems, gen, (item) => {
      if (item.getAttribute('data-rt-shelf-item') !== 'true') {
        item.setAttribute('data-rt-shelf-item', 'true');
      }
      if (item.getAttribute('data-rt-video-vis') !== 'show') {
        item.setAttribute('data-rt-video-vis', 'show');
      }
      if (item.hasAttribute('hidden')) {
        item.removeAttribute('hidden');
        item.setAttribute('data-rt-unhidden', 'true');
      }
      if (item.style.display === 'none') {
        item.style.removeProperty('display');
        item.setAttribute('data-rt-unhidden-style', 'true');
      }
      if (item.hasAttribute('data-rt-empty-slot')) {
        item.removeAttribute('data-rt-empty-slot');
      }
    });

    if (gen !== syncGeneration) return;

    for (const other of nonVideoItems) {
      if (isBlockedOrEmptyAdSlot(other)) {
        if (other.getAttribute('data-rt-empty-slot') !== 'true') {
          other.setAttribute('data-rt-empty-slot', 'true');
        }
      }
    }

    const visibleRenderedCount = populatedItems.filter((el) => el.getBoundingClientRect().height > 20).length;
    const measuredCount = visibleRenderedCount > 0 ? visibleRenderedCount : populatedItems.length;
    const expandingPending = Number(shelf.getAttribute('data-rt-expanding-until') || '0') > Date.now();
    const scrollable = measuredCount > effectiveVideos || expandingPending;
    const hideToggle = scrollable || shelf.getAttribute('data-rt-expanded-by-rt') === 'true' || isShelfExpanded(shelf);

    applyInlineShelfGrid(gridEl, effectiveVideos, '--rt-row-gap', scrollable);
    syncScrollButtons(shelf, gridEl, scrollable);
    setShelfToggleHidden(shelf, gridEl, hideToggle);
    resetSectionContentMargins(shelf);
  }

  async function applyShortsShelfLayout(shelf, gridEl, rawItems, effectiveVideos, effectiveShorts, containerWidth, expanded, gen) {
    const populatedItems = [];
    const emptyItems = [];
    for (const item of rawItems) {
      if (isPopulatedShortItem(item)) {
        populatedItems.push(item);
      } else {
        emptyItems.push(item);
      }
    }

    tryAutoExpandShelf(shelf, gridEl, populatedItems.length, effectiveShorts, false, '--rt-grid-gap');

    const hasPopulated = populatedItems.length > 0;
    const activeItems = hasPopulated ? populatedItems : rawItems;
    const itemsToHide = hasPopulated ? emptyItems : [];

    // NEVER hide any populated Short — reveal all populated Shorts in a single-row strip
    // (scrollable horizontally whenever more Shorts exist than fit in finalCols).
    await processBatched(activeItems, gen, (el) => {
      if (el.getAttribute('data-rt-shorts-vis') !== 'show') {
        el.setAttribute('data-rt-shorts-vis', 'show');
      }
      if (el.hasAttribute('hidden')) {
        el.removeAttribute('hidden');
        el.setAttribute('data-rt-unhidden', 'true');
      }
      if (el.style.display === 'none') {
        el.style.removeProperty('display');
        el.setAttribute('data-rt-unhidden-style', 'true');
      }
    });

    if (gen !== syncGeneration) return;

    for (const empty of itemsToHide) {
      if (empty.getAttribute('data-rt-shorts-vis') !== 'hide') {
        empty.setAttribute('data-rt-shorts-vis', 'hide');
      }
    }

    const visibleRenderedCount = activeItems.filter((el) => el.getBoundingClientRect().height > 20).length;
    const measuredCount = visibleRenderedCount > 0 ? visibleRenderedCount : activeItems.length;
    let finalCols = Math.max(1, Math.min(effectiveShorts, measuredCount || effectiveShorts));

    // Keep standalone 5-item Shorts shelves compact instead of giant ~313x557px billboards,
    // while preserving 100% full-width rows whenever enough Shorts are loaded.
    const shelfWidth = (gridEl && gridEl.clientWidth > 200 ? gridEl.clientWidth : 0) || containerWidth;
    if (shelfWidth > 200 && finalCols < effectiveShorts) {
      const gap = currentSettings.compactLayout ? 10 : 16;
      const currentCardWidth = (shelfWidth - gap * (finalCols - 1)) / finalCols;
      const videoCardWidth = (shelfWidth - gap * (effectiveVideos - 1)) / Math.max(1, effectiveVideos);
      const maxShortWidth = Math.min(205, Math.max(155, videoCardWidth * 0.9));
      if (currentCardWidth > maxShortWidth) {
        const minColsForSize = Math.max(1, Math.ceil((shelfWidth + gap) / (maxShortWidth + gap)));
        finalCols = Math.max(finalCols, Math.min(effectiveShorts, minColsForSize));
      }
    }

    const expandingPending = Number(shelf.getAttribute('data-rt-expanding-until') || '0') > Date.now();
    const scrollable = measuredCount > finalCols || expandingPending;
    const hideToggle = scrollable || shelf.getAttribute('data-rt-expanded-by-rt') === 'true' || isShelfExpanded(shelf);
    shelf.style.setProperty('--rt-shelf-shorts-cols', String(finalCols));
    applyInlineShelfGrid(gridEl, finalCols, '--rt-grid-gap', scrollable);
    syncScrollButtons(shelf, gridEl, scrollable);
    setShelfToggleHidden(shelf, gridEl, hideToggle);
    resetSectionContentMargins(shelf);
  }

  const NON_VIDEO_SHELF_SELECTOR =
    'ytd-backstage-post-thread-renderer, ytd-post-renderer, [is-post], ytd-mini-game-card-view-model, ytd-game-card-view-model, [is-game-card], [is-mini-game-card], a[href^="/playables"]';

  const VIDEO_CARD_SELECTOR =
    'yt-lockup-view-model, ytd-rich-grid-media, ytd-grid-video-renderer, ytd-grid-playlist-renderer, ytd-grid-channel-renderer, ytd-radio-renderer, a[href*="/watch"], a[href*="/playlist"]';

  function countVideoItemsBetweenSections(sectionA, sectionB) {
    if (!sectionA || !sectionB || sectionA === sectionB) return Infinity;
    if (sectionA.parentElement !== sectionB.parentElement) return Infinity;
    let count = 0;
    let cur = sectionA.nextElementSibling;
    while (cur && cur !== sectionB) {
      if (cur.tagName === 'YTD-RICH-ITEM-RENDERER') {
        if (!cur.hasAttribute('hidden') && cur.getAttribute('data-rt-empty-slot') !== 'true') {
          count += 1;
        }
      } else if (cur.tagName === 'YTD-RICH-GRID-ROW') {
        const inner = cur.querySelector(':scope > #contents') || cur;
        for (const child of inner.children) {
          if (
            child.tagName === 'YTD-RICH-ITEM-RENDERER' &&
            !child.hasAttribute('hidden') &&
            child.getAttribute('data-rt-empty-slot') !== 'true'
          ) {
            count += 1;
          }
        }
      }
      cur = cur.nextElementSibling;
    }
    return cur === sectionB ? count : Infinity;
  }

  function mergeNearbyShortsShelves(shelves, getGridEl, getPopulatedItems, effectiveShorts, pageType) {
    if (pageType !== 'home' && pageType !== 'subscriptions') return;
    if (shelves.length < 2) return;

    for (let i = 0; i < shelves.length; i += 1) {
      const targetShelf = shelves[i];
      const targetSection = targetShelf.closest('ytd-rich-section-renderer');
      if (!targetSection || targetSection.getAttribute('data-rt-merged-empty') === 'true') continue;
      if (targetShelf.getAttribute('data-rt-merged-empty') === 'true') continue;

      const targetGrid = getGridEl(targetShelf);
      if (!targetGrid) continue;

      let currentCount = getPopulatedItems(targetShelf).length;

      for (let j = i + 1; j < shelves.length; j += 1) {
        const donorShelf = shelves[j];
        const donorSection = donorShelf.closest('ytd-rich-section-renderer');
        if (!donorSection) continue;

        const donorGrid = getGridEl(donorShelf);
        const donorItems = getPopulatedItems(donorShelf);
        if (!donorGrid || donorItems.length === 0) continue;

        // If Polymer dom-repeat recaptured previously merged Shorts back into a hidden donor shelf,
        // ALWAYS re-claim them back into targetGrid so Shorts never vanish back to 5!
        const alreadyMergedDonor =
          donorSection.getAttribute('data-rt-merged-empty') === 'true' ||
          donorShelf.getAttribute('data-rt-merged-empty') === 'true';

        const itemsBetween = countVideoItemsBetweenSections(targetSection, donorSection);
        const s1Rect = targetSection.getBoundingClientRect();
        const s2Rect = donorSection.getBoundingClientRect();
        const visuallyAdjacent =
          s1Rect.height > 0 && s2Rect.height > 0 && Math.abs(s2Rect.top - s1Rect.bottom) <= 60;

        if (alreadyMergedDonor || (currentCount < effectiveShorts && itemsBetween <= 40) || visuallyAdjacent) {
          isMutatingDom = true;
          try {
            for (const item of donorItems) {
              if (!mergedItemOrigins.has(item)) {
                mergedItemOrigins.set(item, item.parentElement);
              }
              item.setAttribute('data-rt-merged-short', 'true');
              targetGrid.appendChild(item);
            }
            donorSection.setAttribute('data-rt-merged-empty', 'true');
            donorShelf.setAttribute('data-rt-merged-empty', 'true');
          } finally {
            isMutatingDom = false;
          }
          currentCount += donorItems.length;
        }

        if (currentCount >= effectiveShorts && !visuallyAdjacent && !alreadyMergedDonor) {
          break;
        }
      }
    }
  }

  async function syncShelvesAndShorts(active, pageType, effectiveVideos, effectiveShorts, containerWidth, gen) {
    if (!document.body) return;

    if (!active) {
      clearGridAnnotations();
      return;
    }

    const browse = document.querySelector('ytd-browse:not([hidden])');
    if (!browse) return;

    const sections = Array.from(browse.querySelectorAll('ytd-rich-section-renderer'));
    await processBatched(sections, gen, (section) => {
      const shelfKind = classifySection(section);
      if (shelfKind) {
        if (section.getAttribute('data-rt-shelf') !== shelfKind) {
          section.setAttribute('data-rt-shelf', shelfKind);
        }
      } else if (section.hasAttribute('data-rt-shelf')) {
        section.removeAttribute('data-rt-shelf');
      }
    });

    if (gen !== syncGeneration) return;

    // Manage ALL ytd-rich-shelf-renderer Shorts shelves (including 2026 shelves without [is-shorts] / [is-slim-media])
    const allRichShelves = Array.from(browse.querySelectorAll('ytd-rich-shelf-renderer'));
    const richShortsList = allRichShelves.filter(
      (el) =>
        el.hasAttribute('is-shorts') ||
        el.getAttribute('data-rt-merged-empty') === 'true' ||
        Boolean(el.querySelector('ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-rich-grid-slim-media'))
    );
    const richShortsSet = new Set(richShortsList);

    mergeNearbyShortsShelves(
      richShortsList,
      (shelf) => shelf.querySelector('#contents'),
      (shelf) => Array.from(shelf.querySelectorAll('ytd-rich-item-renderer')).filter(isPopulatedShortItem),
      effectiveShorts,
      pageType
    );

    for (const shelf of richShortsList) {
      if (gen !== syncGeneration) return;
      if (shelf.getAttribute('data-rt-merged-empty') === 'true') continue;
      shelf.setAttribute('data-rt-shorts-shelf', 'true');
      const expanded = isShelfExpanded(shelf);
      const rawItems = Array.from(shelf.querySelectorAll('ytd-rich-item-renderer'));
      const gridEl = shelf.querySelector('#contents');
      await applyShortsShelfLayout(shelf, gridEl, rawItems, effectiveVideos, effectiveShorts, containerWidth, expanded, gen);
    }

    // Manage modern grid-shelf-view-model (and any 2026 ViewModel shelf variants)
    const allModernShelves = Array.from(
      browse.querySelectorAll('grid-shelf-view-model, yt-grid-shelf-view-model, yt-shelf-view-model')
    );
    const modernShortsList = allModernShelves.filter(
      (el) =>
        el.getAttribute('data-rt-merged-empty') === 'true' ||
        Boolean(el.querySelector('ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2'))
    );
    const modernShortsSet = new Set(modernShortsList);

    const MODERN_ROW_SELECTOR =
      '.ytGridShelfViewModelGridShelfRow, .ytGridShelfViewModelGridShelfRowV2, .yt-grid-shelf-view-model__grid-shelf-row, [class*="GridShelfRow"]';
    const MODERN_ITEM_SELECTOR =
      '.ytGridShelfViewModelGridShelfItem, .ytGridShelfViewModelGridShelfItemV2, .ytGridShelfViewModelLockupItem, .yt-grid-shelf-view-model__grid-shelf-item, [class*="GridShelfItem"], [class*="GridShelfLockupItem"]';
    const SHELF_HEADER_SELECTOR = 'yt-shelf-header-layout, #rich-shelf-header, #shelf-header, #header, h2';

    const findLowestCommonAncestor = (nodes, boundary) => {
      if (!nodes || nodes.length === 0) return null;
      let ancestor = nodes[0].parentElement;
      while (ancestor && ancestor !== boundary) {
        if (nodes.every((n) => ancestor.contains(n))) {
          return ancestor;
        }
        ancestor = ancestor.parentElement;
      }
      return boundary;
    };

    const getModernGridAndItems = (shelf, cardSelector, containerAttr) => {
      const rows = Array.from(shelf.querySelectorAll(MODERN_ROW_SELECTOR)).filter(
        (r) => r.getAttribute('data-rt-merged-empty') !== 'true'
      );
      let gridEl = rows[0] || null;
      if (rows.length > 1) {
        const lca = findLowestCommonAncestor(rows, shelf);
        const lcaHasHeader = Boolean(lca && lca.querySelector(SHELF_HEADER_SELECTOR));
        if (lca && lca !== shelf && !lcaHasHeader) {
          // Pure rows wrapper: flatten every row AND any intermediate wrapper div into display:contents
          lca.setAttribute(containerAttr, 'true');
          for (const row of rows) {
            if (row.hasAttribute('data-rt-inline-shelf-grid')) {
              clearInlineShelfGrid(row);
            }
            let cur = row;
            while (cur && cur !== lca) {
              if (cur.hasAttribute('data-rt-inline-shelf-grid')) {
                clearInlineShelfGrid(cur);
              }
              cur.setAttribute('data-rt-flattened-row', 'true');
              cur.style.setProperty('display', 'contents', 'important');
              cur = cur.parentElement;
            }
          }
          gridEl = lca;
        } else if (rows[0]) {
          // Rows sit directly alongside the shelf header (or in disjoint wrappers):
          // reversibly consolidate items from rows[1..N] into rows[0] so header stays untouched
          // and all cards flow in ONE single uniform horizontal strip!
          isMutatingDom = true;
          try {
            for (let i = 1; i < rows.length; i += 1) {
              const donorRow = rows[i];
              const childrenToMove = Array.from(donorRow.children).filter(
                (child) => child.matches(cardSelector) || Boolean(child.querySelector(cardSelector))
              );
              for (const item of childrenToMove) {
                if (!mergedItemOrigins.has(item)) {
                  mergedItemOrigins.set(item, item.parentElement);
                }
                item.setAttribute('data-rt-merged-short', 'true');
                rows[0].appendChild(item);
              }
              if (donorRow.children.length === 0) {
                donorRow.setAttribute('data-rt-merged-empty', 'true');
              }
            }
          } finally {
            isMutatingDom = false;
          }
          gridEl = rows[0];
        }
      }
      let rawItems = [];
      for (const row of rows) {
        if (row.getAttribute('data-rt-merged-empty') === 'true') continue;
        for (const child of row.children) {
          if (child.matches(cardSelector) || child.querySelector(cardSelector)) {
            rawItems.push(child);
          }
        }
      }
      if (rawItems.length === 0) {
        rawItems = Array.from(shelf.querySelectorAll(MODERN_ITEM_SELECTOR));
      }
      if (rawItems.length === 0) {
        rawItems = Array.from(shelf.querySelectorAll(cardSelector));
      }
      if (!gridEl && rawItems.length > 0 && rawItems[0].parentElement && rawItems[0].parentElement !== shelf) {
        gridEl = rawItems[0].parentElement;
      }
      for (const item of rawItems) {
        if (item.getAttribute('data-rt-shelf-item') !== 'true') {
          item.setAttribute('data-rt-shelf-item', 'true');
        }
      }
      return { gridEl, rawItems };
    };

    const SHORTS_CARD_SELECTOR = 'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, a[href*="/shorts/"]';

    mergeNearbyShortsShelves(
      modernShortsList,
      (shelf) => getModernGridAndItems(shelf, SHORTS_CARD_SELECTOR, 'data-rt-shorts-container').gridEl,
      (shelf) => getModernGridAndItems(shelf, SHORTS_CARD_SELECTOR, 'data-rt-shorts-container').rawItems.filter(isPopulatedShortItem),
      effectiveShorts,
      pageType
    );

    for (const shelf of modernShortsList) {
      if (gen !== syncGeneration) return;
      if (shelf.getAttribute('data-rt-merged-empty') === 'true') continue;
      shelf.setAttribute('data-rt-shorts-grid', 'true');
      const expanded = isShelfExpanded(shelf);
      const { gridEl, rawItems } = getModernGridAndItems(shelf, SHORTS_CARD_SELECTOR, 'data-rt-shorts-container');
      await applyShortsShelfLayout(shelf, gridEl, rawItems, effectiveVideos, effectiveShorts, containerWidth, expanded, gen);
    }

    // Manage non-Shorts video shelves (Subscriptions "Najtrafniejsze", Live, Music, Podcasts)
    // Auto-expands viewport shelves and lays them out in a sleek 1-row horizontal strip or full-width grid!
    for (const shelf of allRichShelves) {
      if (gen !== syncGeneration) return;
      if (richShortsSet.has(shelf)) continue;
      if (shelf.querySelector(NON_VIDEO_SHELF_SELECTOR)) continue;
      const items = Array.from(shelf.querySelectorAll('ytd-rich-item-renderer'));
      if (!items.some((el) => Boolean(el.querySelector(VIDEO_CARD_SELECTOR)))) continue;

      shelf.setAttribute('data-rt-video-shelf', 'true');
      const gridEl = shelf.querySelector('#contents');
      await applyVideoShelfLayout(shelf, gridEl, items, effectiveVideos, gen);
    }

    for (const shelf of allModernShelves) {
      if (gen !== syncGeneration) return;
      if (modernShortsSet.has(shelf)) continue;
      if (shelf.querySelector(NON_VIDEO_SHELF_SELECTOR)) continue;
      if (!shelf.querySelector(VIDEO_CARD_SELECTOR)) continue;

      shelf.setAttribute('data-rt-video-grid', 'true');
      const { gridEl, rawItems } = getModernGridAndItems(shelf, VIDEO_CARD_SELECTOR, 'data-rt-video-container');
      await applyVideoShelfLayout(shelf, gridEl, rawItems, effectiveVideos, gen);
    }
  }

  async function syncEmptyAdSlotsAndPagination(container, pageType, effectiveVideos, gen) {
    if (!container || gen !== syncGeneration) return;

    const mainItems = [];
    for (const child of container.children) {
      if (child.tagName === 'YTD-RICH-GRID-ROW') {
        const inner = child.querySelector(':scope > #contents') || child;
        for (const rowChild of inner.children) {
          if (rowChild.tagName === 'YTD-RICH-ITEM-RENDERER') mainItems.push(rowChild);
        }
      } else if (child.tagName === 'YTD-RICH-ITEM-RENDERER') {
        mainItems.push(child);
      }
    }

    let visibleItemCount = 0;
    await processBatched(mainItems, gen, (item) => {
      if (isBlockedOrEmptyAdSlot(item)) {
        if (item.getAttribute('data-rt-empty-slot') !== 'true') {
          item.setAttribute('data-rt-empty-slot', 'true');
        }
      } else {
        if (item.hasAttribute('data-rt-empty-slot')) {
          item.removeAttribute('data-rt-empty-slot');
        }
        if (!item.hasAttribute('hidden')) {
          visibleItemCount += 1;
        }
      }
    });

    if (gen !== syncGeneration) return;
    maybeAutoLoadMore(pageType, container, visibleItemCount, effectiveVideos);
  }

  function maybeAutoLoadMore(pageType, container, visibleItemCount, effectiveVideos) {
    if (pageType !== 'home' && pageType !== 'subscriptions') return;
    if (visibleItemCount <= 0) return;

    let hasUnderfilledHomeShorts = false;
    if (pageType === 'home') {
      const homeShorts = document.querySelectorAll(
        'ytd-browse:not([hidden]) [data-rt-shorts-shelf="true"]:not([data-rt-merged-empty="true"]), ytd-browse:not([hidden]) [data-rt-shorts-grid="true"]:not([data-rt-merged-empty="true"])'
      );
      if (homeShorts.length === 1) {
        const s = homeShorts[0];
        const count = s.querySelectorAll('[data-rt-shorts-vis="show"]').length;
        const targetShorts = Number(document.documentElement.style.getPropertyValue('--rt-shorts-per-row') || '8');
        if (count > 0 && count < targetShorts) {
          hasUnderfilledHomeShorts = true;
        }
      }
    }

    const needsMore =
      visibleItemCount % effectiveVideos !== 0 ||
      visibleItemCount < effectiveVideos * 2 ||
      hasUnderfilledHomeShorts;
    if (!needsMore) return;

    const key = `${location.pathname}|${effectiveVideos}`;
    if (key !== autoLoadKey) {
      autoLoadKey = key;
      autoLoadAttempts = 0;
    }
    if (autoLoadAttempts >= 3) return;

    const now = Date.now();
    if (now - lastAutoLoadTs < 1200) return;

    const continuation = container.querySelector(':scope > ytd-continuation-item-renderer');
    if (!continuation || continuation.hasAttribute('hidden')) return;

    const rect = continuation.getBoundingClientRect();
    if (rect.top > window.innerHeight + 1000) return;

    autoLoadAttempts += 1;
    lastAutoLoadTs = now;
    // Dispatch scroll only (NEVER synthetic window resize, which causes YouTube Polymer
    // to re-stamp ytd-rich-shelf-renderer Shorts shelves back to 5 items!)
    window.dispatchEvent(new Event('scroll'));
  }

  function attachResizeObserver(container) {
    if (observedContainer === container) return;
    if (resizeObserver) {
      resizeObserver.disconnect();
    }
    observedContainer = container;
    lastObservedWidth = container ? container.clientWidth : 0;
    if (!container || typeof ResizeObserver === 'undefined') return;

    resizeObserver = new ResizeObserver(() => {
      const nextWidth = container.clientWidth;
      if (Math.abs(nextWidth - lastObservedWidth) >= 2) {
        lastObservedWidth = nextWidth;
        scheduleSync();
      }
    });
    resizeObserver.observe(container);
  }

  function clearPendingTeardown() {
    pendingTeardownStartedAt = 0;
    if (pendingTeardownTimer) {
      clearTimeout(pendingTeardownTimer);
      pendingTeardownTimer = null;
    }
    if (pendingTeardownObserver) {
      pendingTeardownObserver.disconnect();
      pendingTeardownObserver = null;
    }
  }

  function isOldManagedPageStillVisible() {
    if (!lastManagedContainer || !lastManagedContainer.isConnected) return false;
    if (lastManagedContainer.offsetWidth <= 0) return false;
    if (lastManagedBrowse) {
      if (!lastManagedBrowse.isConnected) return false;
      if (lastManagedBrowse.hasAttribute('hidden')) return false;
      if (lastManagedBrowse.offsetWidth <= 0) return false;
      if (lastManagedBrowse.getAttribute('page-subtype') !== lastManagedBrowseSubtype) return false;
    }
    return true;
  }

  function schedulePendingTeardownWatch() {
    if (!pendingTeardownStartedAt) {
      pendingTeardownStartedAt = Date.now();
    }
    if (!pendingTeardownObserver && lastManagedBrowse && lastManagedBrowse.isConnected) {
      pendingTeardownObserver = new MutationObserver(() => {
        if (!isOldManagedPageStillVisible()) {
          clearPendingTeardown();
          scheduleSync(false);
        }
      });
      pendingTeardownObserver.observe(lastManagedBrowse, {
        attributes: true,
        attributeFilter: ['hidden', 'page-subtype'],
      });
    }
    if (pendingTeardownTimer) clearTimeout(pendingTeardownTimer);
    pendingTeardownTimer = setTimeout(() => {
      pendingTeardownTimer = null;
      scheduleSync(false);
    }, 100);
  }

  async function runSync() {
    syncScheduled = false;
    expandedThisSync = 0;
    const gen = ++syncGeneration;
    lastPathname = location.pathname;

    const pageType = GridMath.detectYouTubePage(lastPathname);
    const isChannelShorts = GridMath.isChannelShortsPath(lastPathname);
    const active = GridMath.shouldApplyOnPage(pageType, currentSettings);

    if (!active) {
      const deferTeardown =
        currentSettings.enabled &&
        lastManagedPathname !== '' &&
        lastPathname !== lastManagedPathname &&
        document.documentElement.getAttribute('data-rt-active') === 'true' &&
        isOldManagedPageStillVisible() &&
        (!pendingTeardownStartedAt || Date.now() - pendingTeardownStartedAt < 3500);

      if (deferTeardown) {
        // Departing managed page (e.g. Music -> Movies /feed/storefront) is still visibly
        // rendered while YouTube loads the next route. Keep its layout & hidden "Show more"
        // buttons intact until YouTube actually hides/replaces the old ytd-browse DOM.
        schedulePendingTeardownWatch();
        return;
      }

      clearPendingTeardown();
      lastManagedPathname = '';
      lastManagedContainer = null;
      lastManagedBrowse = null;
      lastManagedBrowseSubtype = null;
    }

    const container = active ? getActiveGridContainer() : null;
    attachResizeObserver(container);

    if (active && container) {
      clearPendingTeardown();
      if (lastManagedPathname !== '' && lastManagedPathname !== lastPathname) {
        resetStaleShelfExpandState(container);
      }
      lastManagedPathname = lastPathname;
      lastManagedContainer = container;
      lastManagedBrowse = container.closest('ytd-browse');
      lastManagedBrowseSubtype = lastManagedBrowse ? lastManagedBrowse.getAttribute('page-subtype') : null;
    }

    // If page is active but #contents is still mid-SPA-transition (offsetWidth === 0), retry shortly
    if (active && !container && getActiveBrowseGrid()) {
      setTimeout(() => scheduleSync(false), 120);
      setTimeout(() => scheduleSync(false), 350);
    }

    const fallbackWidth = Math.max(320, window.innerWidth - 260);
    const rawWidth = container ? container.clientWidth : 0;
    const measuredWidth =
      rawWidth >= Math.min(420, window.innerWidth * 0.45) ? rawWidth : fallbackWidth;
    const { effectiveVideos, effectiveShorts } = GridMath.computeEffectiveColumns({
      containerWidth: measuredWidth,
      videosPerRow: currentSettings.videosPerRow,
      shortsPerRow: currentSettings.shortsPerRow,
      syncShortsWithVideos: true,
      forceExactColumns: currentSettings.forceExactColumns,
      compactLayout: currentSettings.compactLayout,
    });

    applyRootState(pageType, isChannelShorts, active, effectiveVideos, effectiveShorts);
    if (active && container) {
      applyInlineGrid(container, isChannelShorts ? effectiveShorts : effectiveVideos);
    }
    await syncShelvesAndShorts(active, pageType, effectiveVideos, effectiveShorts, measuredWidth, gen);
    if (active && container) {
      await syncEmptyAdSlotsAndPagination(container, pageType, effectiveVideos, gen);
    }
  }

  function scheduleSync(withAdRecheck = false) {
    if (!syncScheduled) {
      syncScheduled = true;
      requestAnimationFrame(() => {
        void runSync();
      });
    }
    if (withAdRecheck) {
      if (adRecheckTimerA) clearTimeout(adRecheckTimerA);
      if (adRecheckTimerB) clearTimeout(adRecheckTimerB);
      adRecheckTimerA = setTimeout(() => scheduleSync(false), 250);
      adRecheckTimerB = setTimeout(() => scheduleSync(false), 800);
    }
  }

  const RELEVANT_MUTATION_TAGS = new Set([
    'YTD-BROWSE',
    'YTD-RICH-GRID-RENDERER',
    'YTD-RICH-GRID-ROW',
    'YTD-RICH-SECTION-RENDERER',
    'YTD-RICH-SHELF-RENDERER',
    'YTD-RICH-ITEM-RENDERER',
    'GRID-SHELF-VIEW-MODEL',
    'YT-GRID-SHELF-VIEW-MODEL',
    'YT-SHELF-VIEW-MODEL',
    'YTD-AD-SLOT-RENDERER',
    'YT-LOCKUP-VIEW-MODEL',
    'YTD-RICH-GRID-MEDIA',
    'YTM-SHORTS-LOCKUP-VIEW-MODEL',
    'YTM-SHORTS-LOCKUP-VIEW-MODEL-V2',
  ]);

  const SHELF_FOOTER_BUTTON_TAGS = new Set([
    'YTD-BUTTON-RENDERER',
    'YT-BUTTON-VIEW-MODEL',
    'BUTTON-VIEW-MODEL',
    'YT-BUTTON-SHAPE',
    'BUTTON',
  ]);

  function isRelevantAddedNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (RELEVANT_MUTATION_TAGS.has(node.tagName)) return true;
    const cls = typeof node.className === 'string' ? node.className : '';
    if (cls.includes('GridShelfRow') || cls.includes('GridShelfItem') || cls.includes('grid-shelf-row')) {
      return true;
    }
    if (
      node.closest &&
      node.closest('[data-rt-video-shelf="true"], [data-rt-shorts-shelf="true"], [data-rt-video-grid="true"], [data-rt-shorts-grid="true"]') &&
      (SHELF_FOOTER_BUTTON_TAGS.has(node.tagName) ||
        Boolean(
          node.querySelector &&
            node.querySelector('button, tp-yt-paper-button, [role="button"], yt-lockup-view-model, ytd-rich-grid-media, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2')
        ))
    ) {
      return true;
    }
    return Boolean(
      node.querySelector &&
        node.querySelector(
          'ytd-rich-item-renderer, ytd-rich-shelf-renderer, grid-shelf-view-model, yt-grid-shelf-view-model, ytd-rich-grid-renderer, yt-lockup-view-model'
        )
    );
  }

  let mutationCoalesceTimer = null;
  let scrollExpandTimer = null;

  function scheduleMutationSync(withAdRecheck) {
    if (mutationCoalesceTimer) return;
    mutationCoalesceTimer = setTimeout(() => {
      mutationCoalesceTimer = null;
      scheduleSync(withAdRecheck);
    }, 16);
  }

  function startObservers() {
    if (!document.body || mutationObserver) return;

    mutationObserver = new MutationObserver((mutations) => {
      if (isMutatingDom) return;
      if (location.pathname !== lastPathname) {
        scheduleSync(true);
        return;
      }
      for (const m of mutations) {
        if (m.type === 'childList') {
          if (m.addedNodes.length > 0) {
            for (const added of m.addedNodes) {
              if (isRelevantAddedNode(added)) {
                const isHome = GridMath.detectYouTubePage(lastPathname) === 'home';
                scheduleMutationSync(isHome);
                return;
              }
            }
          }
          if (
            m.removedNodes.length > 0 &&
            m.target &&
            m.target.closest &&
            m.target.closest('[data-rt-shorts-shelf="true"], [data-rt-shorts-grid="true"]')
          ) {
            // Polymer dom-repeat yanked merged Shorts out of targetGrid — re-sync & re-claim immediately!
            scheduleMutationSync(false);
            return;
          }
        }
      }
    });

    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  async function init() {
    currentSettings = await Settings.loadSettings();
    scheduleSync(true);

    Settings.onSettingsChanged((next) => {
      currentSettings = next;
      if (!next.enabled) {
        clearPendingTeardown();
      }
      scheduleSync(false);
    });

    window.addEventListener('yt-navigate-finish', () => scheduleSync(true), { passive: true });
    window.addEventListener('yt-page-data-updated', () => scheduleSync(true), { passive: true });
    window.addEventListener('popstate', () => scheduleSync(true), { passive: true });
    window.addEventListener('resize', () => scheduleSync(false), { passive: true });
    const onUserScrollInput = () => {
      lastUserInputAt = Date.now();
      clearScrollLock();
    };
    window.addEventListener('wheel', onUserScrollInput, { passive: true });
    window.addEventListener('touchstart', onUserScrollInput, { passive: true });
    window.addEventListener('pointerdown', onUserScrollInput, { passive: true });
    // Safety net: if a user manually clicks any "Show more" / expand button inside a shelf
    // (even when YouTube expands via hidden-attribute toggle instead of DOM insertion),
    // immediately re-sync so newly revealed rows flatten cleanly into 1 horizontal strip!
    document.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted) return;
        const target = e.target;
        if (!target || typeof target.closest !== 'function') return;
        const clickedBtn = target.closest('button, tp-yt-paper-button, [role="button"]');
        if (!clickedBtn || clickedBtn.classList.contains('rt-scroll-btn')) return;
        if (clickedBtn.closest('a[href], ytd-rich-item-renderer, yt-lockup-view-model, #menu, ytd-menu-renderer')) return;
        if (clickedBtn.closest('grid-shelf-view-model, yt-grid-shelf-view-model, yt-shelf-view-model, ytd-rich-shelf-renderer')) {
          setTimeout(() => scheduleSync(false), 80);
          setTimeout(() => scheduleSync(false), 360);
        }
      },
      { passive: true, capture: true }
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', ' ', 'Home', 'End'].includes(e.key)) {
          onUserScrollInput();
        }
      },
      { passive: true }
    );
    window.addEventListener(
      'scroll',
      () => {
        if (scrollLock) {
          if (Date.now() < scrollLock.until) {
            if (Math.abs(window.scrollY - scrollLock.y) > 2 || Math.abs(window.scrollX - scrollLock.x) > 2) {
              window.scrollTo(scrollLock.x, scrollLock.y);
            }
            return;
          }
          scrollLock = null;
        }
        // Leading + trailing 100ms throttle with safe +450px below-the-fold lookahead
        // (0px drift guaranteed by scroll-guard.js blocking scrollIntoView & .focus() in MAIN world!).
        const triggerScrollExpand = () => {
          lastScrollExpandRun = Date.now();
          const lookahead = window.scrollY > 40 ? window.innerHeight + 450 : window.innerHeight - 40;
          const candidates = document.querySelectorAll(
            '[data-rt-video-shelf="true"]:not([data-rt-expanded-by-rt="true"]), [data-rt-video-grid="true"]:not([data-rt-expanded-by-rt="true"])'
          );
          for (const el of candidates) {
            if (el.getAttribute('data-rt-auto-expanded') === 'true') continue;
            const r = el.getBoundingClientRect();
            if (r.height >= 180 && r.top <= lookahead && r.bottom >= 40) {
              scheduleSync(false);
              return;
            }
          }
        };
        const now = Date.now();
        if (window.scrollY > 40 && now - lastScrollExpandRun >= 100) {
          triggerScrollExpand();
        }
        if (scrollExpandTimer) clearTimeout(scrollExpandTimer);
        scrollExpandTimer = setTimeout(() => {
          scrollExpandTimer = null;
          triggerScrollExpand();
        }, 100);
      },
      { passive: true }
    );

    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          startObservers();
          scheduleSync(true);
        },
        { once: true }
      );
    } else {
      startObservers();
    }
  }

  void init();
})();
