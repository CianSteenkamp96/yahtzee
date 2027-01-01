import { chromium } from '@playwright/test';

import { RATE } from '../../src/ui/sounds/sets.ts';

/** Lets the browser of our tests read any recording, as one channel at `RATE`. Node cannot read MP3. */
export async function decode(files: readonly Uint8Array[]): Promise<Float32Array[]> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const decoded: Float32Array[] = [];
    for (const file of files) {
      const samples = await page.evaluate(
        async ([text, rate]) => {
          const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
          const sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
          const channels = Array.from({ length: sound.numberOfChannels }, (_, channel) =>
            sound.getChannelData(channel),
          );
          return Array.from(
            { length: sound.length },
            (_, at) =>
              channels.reduce((sum, samples) => sum + (samples[at] ?? 0), 0) / channels.length,
          );
        },
        [Buffer.from(file).toString('base64'), RATE] as const,
      );
      decoded.push(Float32Array.from(samples));
    }
    return decoded;
  } finally {
    await browser.close();
  }
}
