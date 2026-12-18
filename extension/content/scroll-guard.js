(() => {
  'use strict';

  function isGuardedExpandingElement(el) {
    return Boolean(
      el &&
        typeof el.closest === 'function' &&
        document.documentElement &&
        document.documentElement.getAttribute('data-rt-active') === 'true' &&
        el.closest('[data-rt-expanding-active="true"], [data-rt-inert-guard="true"]')
    );
  }

  const origScrollIntoView = Element.prototype.scrollIntoView;
  if (typeof origScrollIntoView === 'function') {
    Element.prototype.scrollIntoView = function (...args) {
      if (isGuardedExpandingElement(this)) return;
      return origScrollIntoView.apply(this, args);
    };
  }

  const origScrollIntoViewIfNeeded = Element.prototype.scrollIntoViewIfNeeded;
  if (typeof origScrollIntoViewIfNeeded === 'function') {
    Element.prototype.scrollIntoViewIfNeeded = function (...args) {
      if (isGuardedExpandingElement(this)) return;
      return origScrollIntoViewIfNeeded.apply(this, args);
    };
  }

  // Block YouTube's focusNextExpandedItem from calling .focus() on the 4th card's
  // a#video-title-link during auto-expansion (prevents both focus-scroll and focus ring flash).
  const origFocus = HTMLElement.prototype.focus;
  if (typeof origFocus === 'function') {
    HTMLElement.prototype.focus = function (...args) {
      if (isGuardedExpandingElement(this)) return;
      return origFocus.apply(this, args);
    };
  }

  // If the user explicitly clicks inside an expanding shelf, release the expanding guard immediately.
  window.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target;
      const shelf = target && typeof target.closest === 'function' ? target.closest('[data-rt-expanding-active="true"]') : null;
      if (shelf) shelf.removeAttribute('data-rt-expanding-active');
    },
    { passive: true, capture: true }
  );
})();
