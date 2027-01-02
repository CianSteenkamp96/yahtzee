/** Where the address for updates of the Android app is, and the one of our page. Nowhere else. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The newest APK, at the address for updates. The button on `/get` leads to it, so it never gets another name. */
export const NEWEST_APK = 'app.apk';

export type Values = {
  /** Where the app looks for a new version. */
  readonly updateAddress: string;
  /** Of the web app. */
  readonly page: string;
};

export function valuesIn(root: string): Values {
  const lines = readFileSync(join(root, 'android/gradle.properties'), 'utf8');
  return {
    updateAddress: lines.match(/^updateAddress=(.*)$/m)?.[1]?.trim() ?? '',
    page: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage ?? '',
  };
}

/**
 * If everyone can reach it, and the name of a file can come right behind it, as the app does. A name that ends in `.test` can never
 * exist. It stands where the real one still has to come.
 */
export function isRealAddress(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, origin, pathname } = new URL(address);
  const isFolder = address === origin + pathname && address.endsWith('/');
  const isPublic = /\.[a-z]{2,}$/.test(hostname) && !hostname.endsWith('.test');
  return protocol === 'https:' && isFolder && isPublic;
}
