/** Puts the part for this device first. Without this the page says the same, in another order. */
function device(): string {
  if (/Android/.test(navigator.userAgent)) return 'android';
  // An iPad says that it is a Mac. No Mac has a screen that you touch.
  const isTouched = /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 0;
  return isTouched || /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : 'laptop';
}

const part = document.querySelector(`[data-for="${device()}"]`);
if (part) part.parentElement?.prepend(part);
