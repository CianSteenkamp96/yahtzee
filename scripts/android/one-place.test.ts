import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { APP_NAME } from '../../src/ui/app-name.ts';

const files = globSync('android/**/*.{gradle,properties,json,xml,java,html}', {
  exclude: (path) => /(^|\/)(build|\.gradle)(\/|$)/.test(path),
});
const filesWith = (text: string) =>
  files.filter((file) => readFileSync(file, 'utf8').toLowerCase().includes(text.toLowerCase()));
const ID = readFileSync('android/gradle.properties', 'utf8').match(/^appId=(.*)$/m)?.[1] ?? '';

test('the name under the icon comes only from app-name.ts, so a new name is one line', () => {
  expect(files).toContain('android/app/src/main/AndroidManifest.xml');
  expect(filesWith(APP_NAME)).toEqual([]);
});

test('the id of the app is in one place, and says nothing about its name', () => {
  expect(filesWith(ID)).toEqual(['android/gradle.properties']);
  expect(ID.toLowerCase()).not.toContain(APP_NAME.toLowerCase());
});

test('the id is one that may go away, until the first real release', () => {
  expect(ID).toMatch(/^[a-z]+(\.[a-z]+)+\.test$/);
});
