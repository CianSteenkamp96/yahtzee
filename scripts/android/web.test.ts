import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { makeWeb, pageOf } from './web.ts';

const place = mkdtempSync(join(tmpdir(), 'web-'));
afterEach(() => rmSync(place, { recursive: true, force: true }));

const HEADERS = `/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; frame-ancestors 'none'
`;
const HTML = '<!doctype html><html lang="en"><head><title>Dice</title></head></html>';

test('the page in the app says itself what it may load', () => {
  expect(pageOf(HTML, HEADERS)).toBe(
    `<!doctype html><html class="android" lang="en"><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'" /><title>Dice</title></head></html>`,
  );
});

test('a page that looks different stops the build', () => {
  expect(() => pageOf(HTML, 'X-Other: yes')).toThrow();
  expect(() => pageOf('<title>Dice</title>', HEADERS)).toThrow();
});

test('only what the app uses comes along, and nothing stays from before', () => {
  const [from, to] = [join(place, 'from'), join(place, 'to')];
  for (const folder of [join(from, 'assets'), to]) mkdirSync(folder, { recursive: true });
  const files = [
    'sw.js',
    'manifest.webmanifest',
    'icon-192.png',
    'icon.svg',
    'assets/a.js',
    'get.html',
    'assets/get-1.js',
  ];
  for (const file of files) writeFileSync(join(from, file), file);
  writeFileSync(join(from, '_headers'), HEADERS);
  writeFileSync(join(from, 'index.html'), HTML);
  writeFileSync(join(to, 'old.js'), '');
  makeWeb(from, to);
  expect(readdirSync(to).sort()).toEqual(['assets', 'icon.svg', 'index.html']);
  expect(readdirSync(join(to, 'assets'))).toEqual(['a.js']);
  expect(readFileSync(join(to, 'index.html'), 'utf8')).toContain('Content-Security-Policy');
});
