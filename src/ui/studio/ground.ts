import type { Ground } from '../dice/index.ts';

/** From the middle of a die to its corner, in die sizes. */
const CORNER = Math.SQRT1_2;
/** To the sides there is less room, so there the corner of a die at an angle can be cut off for a moment. */
const HALF = 0.5;
/**
 * On a low phone there is less room than dice need to pass each other. Then they roll over the button
 * for a moment, which does nothing during a throw, and not behind the card, where nobody sees them.
 */
const LEAST = { above: 0.6, below: 1.1 };

/**
 * Where the dice lie in Studio. The style sheet chooses between one row and two, so this measures them
 * in `dice`, the element that holds the five. They stay within the sides of the floor around it.
 */
export function studioGround({ dice }: { dice: HTMLElement }): Ground {
  const boxes = [...dice.querySelectorAll<HTMLElement>('.die')].map((die) => {
    const { x, y, width, height } = die.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  const size = Number.parseFloat(getComputedStyle(dice.querySelector('.die') ?? dice).fontSize);
  const around = dice.getBoundingClientRect();
  const middle = { x: around.x + around.width / 2, y: around.y + around.height / 2 };
  const places = boxes.map(({ x, y }) => ({
    x: (x - middle.x) / size,
    y: (y - middle.y) / size,
    angle: 0,
  }));
  const floor = (dice.closest('.studio-floor') ?? dice).getBoundingClientRect();
  const area = (dice.parentElement ?? dice).getBoundingClientRect();
  const farthest = Math.max(...places.map(({ x }) => Math.abs(x)));
  const aside = Math.max(farthest, floor.width / 2 / size - HALF);
  const up = (middle.y - area.top) / size - CORNER;
  const down = (area.bottom - middle.y) / size - CORNER;
  return {
    places,
    keepsHeld: true,
    edge: {
      left: -aside,
      right: aside,
      top: -Math.max(LEAST.above, up),
      bottom: Math.max(LEAST.below, down),
    },
  };
}
