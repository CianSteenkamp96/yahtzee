/** Where the lines of the graph are, from low to high: 3 to 5 round numbers around all scores. */
export function scaleOf(scores: readonly number[]): readonly number[] {
  const low = Math.min(...scores);
  const high = Math.max(...scores);
  /** At least 50, and a part of the distance between the lowest and the highest score. */
  const stepFor = (parts: number) => Math.max(Math.ceil((high - low) / parts / 50), 1) * 50;
  const firstFor = (step: number) => Math.floor(low / step) * step;
  const stepsFor = (step: number) => Math.ceil((high - firstFor(step)) / step);
  // A quarter does not fit if the lowest score is far above its line. A third always does.
  const step = stepsFor(stepFor(4)) <= 4 ? stepFor(4) : stepFor(3);
  // With numbers that are too big to be exact, it still may not be more.
  const steps = Math.min(Math.max(stepsFor(step), 2), 4);
  return Array.from({ length: steps + 1 }, (_, index) => firstFor(step) + index * step);
}
