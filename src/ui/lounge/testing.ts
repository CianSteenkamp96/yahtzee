/** Measures how dice lie, without the rule that placed them. Only for tests. */
import type { Lie } from './lie.ts';

type Point = [x: number, y: number];

/** The four corners of the square that a die is, without its rounding. */
export const corners = ({ x, y, angle }: Lie): Point[] => {
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const around: Point[] = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  return around.map(([a, b]) => [x + a * cos - b * sin, y + a * sin + b * cos]);
};
/** The room between two squares, or less than 0 when they touch: the widest gap along their sides. */
export function between(one: Lie, other: Lie): number {
  const gaps = [one.angle, one.angle + 90, other.angle, other.angle + 90].map((degrees) => {
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    const [a, b] = [one, other].map((lie) => corners(lie).map(([x, y]) => x * cos + y * sin)) as [
      number[],
      number[],
    ];
    return Math.max(Math.min(...a) - Math.max(...b), Math.min(...b) - Math.max(...a));
  });
  return Math.max(...gaps);
}
