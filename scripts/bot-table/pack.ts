/** Writes whole numbers as short text. `unpack` in `src/bots/table-shape.ts` does the opposite. */
export function pack(numbers: Int16Array): string {
  const bytes = new Uint8Array(numbers.length * 2);
  let last = 0;
  numbers.forEach((number, i) => {
    const change = number - last;
    last = number;
    const code = change >= 0 ? 2 * change : -2 * change - 1;
    if (code > 65535) throw new RangeError(`A change of ${change} is too large`);
    bytes[i] = code % 256;
    bytes[numbers.length + i] = Math.floor(code / 256);
  });
  return Buffer.from(bytes).toString('base64');
}
