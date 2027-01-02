/** If the last thing that someone did was a tap or a click, and not a key. */
const TAPPED = 'data-tapped';
const root = () => document.documentElement;

/** Keeps track of it, also for the style sheets. Returns how to stop. */
export function watchLastInput(): () => void {
  const tap = () => root().setAttribute(TAPPED, '');
  const key = () => root().removeAttribute(TAPPED);
  addEventListener('pointerdown', tap, true);
  addEventListener('keydown', key, true);
  return () => {
    removeEventListener('pointerdown', tap, true);
    removeEventListener('keydown', key, true);
  };
}

/**
 * For `onFocusIn`. With the keyboard, Firefox leaves what is partly in view where it is, so also half under
 * a button that stays in view. Not after a tap: then what you tap would move away from your finger.
 */
export function scrollClear({ target }: Event) {
  if (root().hasAttribute(TAPPED)) return;
  (target as Element).scrollIntoView({ block: 'nearest' });
}
