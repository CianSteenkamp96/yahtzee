/** Where the lines of the graph are, from low to high: 3 to 5 round numbers around all scores. */
export function scaleOf(scores: readonly number[]): readonly number[] {
  const low = Math.min(...scores);
  const high = Math.max(...scores);
  for (let step = 50; ; step += 50) {
    const first = Math.floor(low / step) * step;
    const steps = Math.max(Math.ceil((high - first) / step), 2);
    if (steps <= 4) return Array.from({ length: steps + 1 }, (_, index) => first + index * step);
  }
}
