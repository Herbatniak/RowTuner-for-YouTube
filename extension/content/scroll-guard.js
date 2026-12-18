(() => {
  'use strict';

  const origScrollIntoView = Element.prototype.scrollIntoView;
  if (typeof origScrollIntoView === 'function') {
    Element.prototype.scrollIntoView = function (...args) {
      if (
        this &&
        typeof this.closest === 'function' &&
        document.documentElement &&
        document.documentElement.getAttribute('data-rt-active') === 'true' &&
        this.closest('[data-rt-expanding-active="true"], [data-rt-inert-guard="true"]')
      ) {
        return;
      }
      return origScrollIntoView.apply(this, args);
    };
  }

  const origScrollIntoViewIfNeeded = Element.prototype.scrollIntoViewIfNeeded;
  if (typeof origScrollIntoViewIfNeeded === 'function') {
    Element.prototype.scrollIntoViewIfNeeded = function (...args) {
      if (
        this &&
        typeof this.closest === 'function' &&
        document.documentElement &&
        document.documentElement.getAttribute('data-rt-active') === 'true' &&
        this.closest('[data-rt-expanding-active="true"], [data-rt-inert-guard="true"]')
      ) {
        return;
      }
      return origScrollIntoViewIfNeeded.apply(this, args);
    };
  }
})();
