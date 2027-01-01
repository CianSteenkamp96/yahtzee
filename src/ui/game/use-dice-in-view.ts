import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/**
 * Brings the dice back into view for who scrolled away from them, where the page scrolls. With every
 * new `turn` also the name of the player, and with every new number of `rolls` only the dice.
 */
export function useDiceInView(
  dice: RefObject<HTMLElement | null>,
  turn: string,
  rolls: number,
): void {
  const seen = useRef({ turn, rolls });
  useEffect(() => {
    const isTurn = seen.current.turn !== turn;
    if (!isTurn && seen.current.rolls === rolls) return;
    seen.current = { turn, rolls };
    const area = dice.current?.parentElement;
    const main = area?.closest('main');
    if (area && main) show([area, isTurn && main.querySelector('h1')], main);
  }, [turn, rolls]);
}

/** Scrolls no further than it takes to show all of these, or their top if that is too much. */
function show(parts: (Element | null | false)[], main: Element) {
  const root = document.documentElement;
  if (root.scrollHeight <= root.clientHeight) return;
  const boxes = parts.flatMap((part) => (part ? [part.getBoundingClientRect()] : []));
  const [left, right, top, bottom] = [
    Math.min(...boxes.map((box) => box.left)),
    Math.max(...boxes.map((box) => box.right)),
    Math.min(...boxes.map((box) => box.top)),
    Math.max(...boxes.map((box) => box.bottom)),
  ];
  const start = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
  // On a phone the big button lies over what scrolls. On its side it is next to the dice.
  const button = main.querySelector('.studio-button, .lounge-button')?.getBoundingClientRect();
  const isUnder = button && button.left < right && button.right > left;
  const end = Math.min(root.clientHeight, isUnder ? button.top : Number.POSITIVE_INFINITY);
  const isAbove = top < start || bottom - top > end - start;
  const by = isAbove ? top - start : Math.max(0, bottom - end);
  if (Math.abs(by) < 1) return;
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollBy({ top: by, behavior: isCalm ? 'instant' : 'smooth' });
}
