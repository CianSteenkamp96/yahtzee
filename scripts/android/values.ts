/**
 * What the Android app is known by. The id, the address for updates and both public keys are in `android/gradle.properties`,
 * and the address of our page is in `package.json`. Nowhere else.
 */
import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The newest APK, at the address for updates. The button on `/get` leads to it, so it never gets another name. */
export const NEWEST_APK = 'app.apk';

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

/** Every sentence is something that still has to be filled in. */
export function notReal({ id, updateAddress, updateKey, appKey, page }: Values): string[] {
  const problems: string[] = [];
  const check = (isGood: boolean, problem: string) => void (isGood || problems.push(problem));
  check(/^[a-z]\w*(\.[a-z]\w*)+$/.test(id) && !id.endsWith('.test'), `appId is not real: ${id}`);
  check(isRealAddress(updateAddress), `updateAddress is not real: ${updateAddress}`);
  // It has no `/` at its end.
  check(isRealAddress(`${page}/`), `homepage in package.json is not real: ${page}`);
  check(isUpdateKey(updateKey), 'updateKey is not the public half of a P-256 key');
  check(/^[0-9a-f]{64}$/.test(appKey), 'appKey is not a SHA-256');
  return problems;
}

function isUpdateKey(key: string): boolean {
  try {
    const { asymmetricKeyDetails } = publicKeyOf(key);
    return asymmetricKeyDetails?.namedCurve === 'prime256v1';
  } catch {
    return false;
  }
}

export const publicKeyOf = (key: string) =>
  createPublicKey({ key: Buffer.from(key, 'base64'), type: 'spki', format: 'der' });
