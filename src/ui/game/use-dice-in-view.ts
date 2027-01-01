import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/**
 * Brings the dice back into view for who scrolled away from them, where the page scrolls. When the
 * turn of a person begins also their name, and when they roll only the dice. `turn` is another text
 * for every turn of a person, and `null` in between: who reads their card while bots play goes on.
 */
export function useDiceInView(
  dice: RefObject<HTMLElement | null>,
  turn: string | null,
  rolls: number,
): void {
  const seen = useRef({ turn, rolls });
  useEffect(() => {
    const last = seen.current;
    seen.current = { turn, rolls };
    const isNew = turn !== last.turn;
    if (turn === null || (!isNew && rolls === last.rolls)) return;
    const area = dice.current?.parentElement;
    const main = area?.closest('main');
    if (area && main) show(area, isNew ? main.querySelector('h1') : null, main);
  }, [turn, rolls]);
}

/** If it stays where it is when the page scrolls. */
const isStuck = (part: Element): boolean =>
  getComputedStyle(part).position === 'sticky' ||
  (part.parentElement !== null && isStuck(part.parentElement));

/** Scrolls no further than it takes to show both. If that is too much, the dice are enough. */
function show(dice: Element, title: Element | null, main: Element) {
  const root = document.documentElement;
  // The bars of the phone.
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(root);
  const start = Number.parseFloat(scrollPaddingTop) || 0;
  const button = main.querySelector('.studio-button, .lounge-button');
  const [area, name, big] = [dice, title, button].map((part) => part?.getBoundingClientRect());
  if (!area) return;
  // With large text the big button lies over what scrolls.
  const end = Math.min(root.clientHeight, big?.top ?? Number.POSITIVE_INFINITY);
  const fits = (top: number, bottom: number) => bottom - top <= end - start;
  let { top, bottom } = area;
  if (isStuck(dice)) {
    if (!name) return;
    ({ top, bottom } = name);
  } else if (name && fits(Math.min(top, name.top), Math.max(bottom, name.bottom))) {
    [top, bottom] = [Math.min(top, name.top), Math.max(bottom, name.bottom)];
  }
  let by = top < start || !fits(top, bottom) ? top - start : Math.max(0, bottom - end);
  // Never away from the button that someone just used. So on a short screen it goes less far.
  if (button && big && !isStuck(button) && big.bottom <= root.clientHeight) {
    const lowest = root.clientHeight - (Number.parseFloat(scrollPaddingBottom) || 0);
    by = Math.max(by, Math.min(0, big.bottom - lowest));
  }
  if (Math.abs(by) < 1) return;
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollBy({ top: by, behavior: isCalm ? 'instant' : 'smooth' });
}
