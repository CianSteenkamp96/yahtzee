import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { APP_NAME } from '../../src/ui/app-name.ts';
import { valuesIn } from './values.ts';

const files = globSync('android/**/*.{gradle,properties,json,xml,java,html}', {
  exclude: (path) => /(^|\/)(build|\.gradle)(\/|$)/.test(path),
});
const filesWith = (text: string) =>
  files.filter((file) => readFileSync(file, 'utf8').toLowerCase().includes(text.toLowerCase()));
const ID = valuesIn('.').id;

test('the name under the icon comes only from app-name.ts, so a new name is one line', () => {
  expect(files).toContain('android/app/src/main/AndroidManifest.xml');
  expect(filesWith(APP_NAME)).toEqual([]);
});

test('the id of the app is in one place, and says nothing about its name', () => {
  expect(filesWith(ID)).toEqual(['android/gradle.properties']);
  expect(ID.toLowerCase()).not.toContain(APP_NAME.toLowerCase());
});

test('the id and the app key are the ones that phones know, for ever', () => {
  const { id, appKey } = valuesIn('.');
  const say = 'Phones would see another app, and could never get an update again';
  expect(id, say).toBe('dev.workers.burnpile.dice');
  expect(appKey, say).toBe('1cc548f3b1f939064505dc79594789863bf4d4cca916a453555661bc3257b007');
});

test('the program that fetches Gradle is the one that Gradle published for this version', () => {
  const settings = readFileSync('android/gradle/wrapper/gradle-wrapper.properties', 'utf8');
  expect(settings).toContain('/gradle-9.9.4-bin.zip');
  const jar = readFileSync('android/gradle/wrapper/gradle-wrapper.jar');
  // From https://gradle.org/release-checksums/
  expect(createHash('sha256').update(jar).digest('hex')).toBe(
    '621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8',
  );
});
