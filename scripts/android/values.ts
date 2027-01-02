/**
 * What the Android app is known by. The id, the address for updates and both public keys are in `android/gradle.properties`,
 * and the address of our page is in `package.json`. Nowhere else.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Values = {
  readonly id: string;
  /** Where the app looks for a new version. */
  readonly updateAddress: string;
  /** The public half, in Base64. */
  readonly updateKey: string;
  /** The SHA-256 of the certificate that Android knows the app by. */
  readonly appKey: string;
  /** Of the web app. */
  readonly page: string;
};

export function valuesIn(root: string): Values {
  const lines = readFileSync(join(root, 'android/gradle.properties'), 'utf8');
  const of = (name: string) => lines.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
  return {
    id: of('appId'),
    updateAddress: of('updateAddress'),
    updateKey: of('updateKey'),
    appKey: of('appKey').replaceAll(':', '').toLowerCase(),
    page: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage ?? '',
  };
}

/** A name that ends in `.test` can never exist. It stands where the real one still has to come. */
export function isRealAddress(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' && /\.[a-z]{2,}$/.test(hostname) && !hostname.endsWith('.test');
}
