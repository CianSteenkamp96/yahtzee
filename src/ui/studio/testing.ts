/** Only for tests. */
import type { Ground } from '../dice/index.ts';

const at = (...places: (readonly [number, number])[]) =>
  places.map(([x, y]) => ({ x, y, angle: 0 }));

/** What `studioGround` measures at these sizes. A browser test compares them. */
export const STUDIO_GROUNDS = {
  '360 x 640': {
    places: at([-2.429, 0], [-1.214, 0], [0, 0], [1.214, 0], [2.429, 0]),
    keepsHeld: true,
    edge: { left: -2.714, right: 2.714, top: -0.6, bottom: 1.1 },
  },
  '390 x 844': {
    places: at([-1.273, -0.66], [0, -0.66], [1.272, -0.66], [-0.636, 0.66], [0.636, 0.66]),
    keepsHeld: true,
    edge: { left: -1.915, right: 1.915, top: -0.645, bottom: 1.1 },
  },
  '412 x 915': {
    places: at([-1.206, -0.66], [0, -0.66], [1.206, -0.66], [-0.603, 0.66], [0.603, 0.66]),
    keepsHeld: true,
    edge: { left: -1.433, right: 1.433, top: -0.636, bottom: 1.1 },
  },
  '430 x 932': {
    places: at([-1.195, -0.66], [0, -0.66], [1.195, -0.66], [-0.598, 0.66], [0.598, 0.66]),
    keepsHeld: true,
    edge: { left: -1.407, right: 1.407, top: -0.634, bottom: 1.1 },
  },
  '1280 x 800': {
    places: at([-1.175, -0.66], [0, -0.66], [1.175, -0.66], [-0.587, 0.66], [0.587, 0.66]),
    keepsHeld: true,
    edge: { left: -1.809, right: 1.809, top: -1.63, bottom: 1.75 },
  },
} as const satisfies Record<string, Ground>;
