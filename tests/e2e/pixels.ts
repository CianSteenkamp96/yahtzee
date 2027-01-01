import type { Locator, Page } from '@playwright/test';

/** Where a pip can be on a die, as parts of its size. The numbers on a die are made of these. */
const SPOTS = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.5],
  [0.5, 0.5],
  [0.75, 0.5],
  [0.25, 0.75],
  [0.75, 0.75],
] as const;
/** Which spots a number uses, in the order of SPOTS. Two and three may be drawn in two ways. */
const NUMBERS: Record<string, number> = {
  '0001000': 1,
  '1000001': 2,
  '0100010': 2,
  '1001001': 3,
  '0101010': 3,
  '1100011': 4,
  '1101011': 5,
  '1110111': 6,
};

/**
 * Reads the number of a white die with dark pips from the screen, by looking for the pips. Gives
 * the pattern when it is no number.
 */
export async function readDie(die: Locator, angle = 0): Promise<number | string> {
  const body = die.locator('.die-body');
  const png = (await body.screenshot()).toString('base64');
  const size = await body.evaluate((element) => (element as HTMLElement).offsetWidth);
  const pattern = await body.evaluate(
    async (_, { png, spots, angle, size }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      context.drawImage(image, 0, 0);
      const turn = (angle * Math.PI) / 180;
      const scale = devicePixelRatio * size;
      return spots
        .map(([left, top]) => {
          const [x, y] = [(left - 0.5) * scale, (top - 0.5) * scale];
          const [red = 255] = context.getImageData(
            Math.round(image.width / 2 + x * Math.cos(turn) - y * Math.sin(turn)),
            Math.round(image.height / 2 + x * Math.sin(turn) + y * Math.cos(turn)),
            1,
            1,
          ).data;
          return red < 100 ? '1' : '0';
        })
        .join('');
    },
    { png, spots: SPOTS, angle, size },
  );
  return NUMBERS[pattern] ?? pattern;
}

/**
 * For each pip inside `area`: the lowest contrast between its middle and any pixel around it, and
 * which die it is on.
 */
export async function contrastOfPips(area: Locator): Promise<{ die: string; contrast: number }[]> {
  const png = (await area.screenshot()).toString('base64');
  return area.evaluate(async (element, png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.width, image.height];
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const origin = element.getBoundingClientRect();
    const scale = image.width / origin.width;
    const linear = Array.from({ length: 256 }, (_, byte) => {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const light = (x: number, y: number) => {
      const start = (Math.floor(y) * image.width + Math.floor(x)) * 4;
      const part = (offset: number) => linear[data[start + offset] as number] as number;
      return 0.2126 * part(0) + 0.7152 * part(1) + 0.0722 * part(2);
    };
    return [...element.querySelectorAll('.die-pip')].map((pip) => {
      const box = pip.getBoundingClientRect();
      const radius = (box.width / 2) * scale;
      const nearX = (box.x - origin.x) * scale + radius;
      const nearY = (box.y - origin.y) * scale + radius;
      const ink = light(nearX, nearY);
      // The browser draws on whole pixels, so look where the middle of the pip really is.
      const inked: [number, number][] = [];
      for (let down = -radius - 2; down <= radius + 2; down++) {
        for (let right = -radius - 2; right <= radius + 2; right++) {
          const same = Math.abs(light(nearX + right, nearY + down) - ink) < 0.01;
          if (same) inked.push([nearX + right, nearY + down]);
        }
      }
      const x = inked.reduce((sum, [right]) => sum + right, 0) / inked.length;
      const y = inked.reduce((sum, [, down]) => sum + down, 0) / inked.length;
      // Every pixel in a ring around the pip. The edge itself is blurred by the screen.
      const [inner, outer] = [radius * 1.25, radius * 1.5];
      let contrast = 21;
      for (let down = -outer; down <= outer; down++) {
        for (let right = -outer; right <= outer; right++) {
          const distance = Math.hypot(right, down);
          if (distance < inner || distance > outer) continue;
          const around = light(x + right, y + down);
          const ratio = (Math.max(ink, around) + 0.05) / (Math.min(ink, around) + 0.05);
          contrast = Math.min(contrast, ratio);
        }
      }
      return { die: pip.closest('[title]')?.getAttribute('title') ?? '', contrast };
    });
  }, png);
}

/** Which part of the pixels clearly differs between two pictures of the same size, from 0 to 1. */
export async function difference(page: Page, one: Buffer, other: Buffer): Promise<number> {
  return page.evaluate(
    async (pictures) => {
      const [first, second] = await Promise.all(
        pictures.map(async (png) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext('2d') as CanvasRenderingContext2D;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      if (!first || first.length !== second?.length) return 1;
      const differs = first.filter((value, index) => Math.abs(value - (second[index] ?? 0)) > 24);
      return differs.length / first.length;
    },
    [one.toString('base64'), other.toString('base64')],
  );
}
