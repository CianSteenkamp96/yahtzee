import { expect, test } from 'vitest';
import { type Job, jobs, makeKeys, wordsOf } from './containers.ts';

const images = { build: 'sha256:b', page: 'sha256:p', emulator: 'sha256:e' };
const all: Record<keyof typeof jobs, Job> = {
  install: jobs.install(images, '/t/build'),
  buildPage: jobs.buildPage(images, '/t/build'),
  buildApk: jobs.buildApk(images, '/t/build', '/t/store'),
  signApk: jobs.signApk(images, '/keys', '/keys/password.txt', '/t/work'),
  takeWeb: jobs.takeWeb(images, '/t/work/signed.apk', '/t/web'),
  signList: jobs.signList(images, '/t/clean', '/keys', '/t/list'),
  upload: jobs.upload(images, '/t/tools', '/keys', '/t/site'),
  tryUpload: jobs.tryUpload(images, '/t/tools', '/t/site'),
};
const namesWith = (has: (words: string[]) => boolean) =>
  Object.entries(all)
    .filter(([, job]) => has(wordsOf(job)))
    .map(([name]) => name);
const mountsOf = (job: Job) => wordsOf(job).filter((word) => word.startsWith('type=bind'));

test('each container that needs a key sees that one and no other, and cannot change it', () => {
  const keys = Object.entries(all).flatMap(([name, job]) =>
    mountsOf(job)
      .filter((mount) => mount.includes('/keys'))
      .map((mount) => [name, mount]),
  );
  expect(keys).toEqual([
    ['signApk', 'type=bind,src=/keys/app.p12,dst=/app.p12,readonly'],
    ['signList', 'type=bind,src=/keys/page-updates.pem,dst=/update.pem,readonly'],
    ['upload', 'type=bind,src=/keys/cloudflare.env,dst=/cloudflare.env,readonly'],
  ]);
});

test('what signs has no network, and only three others have one', () => {
  expect(namesWith((words) => !words.includes('--network=none'))).toEqual([
    'install',
    'buildApk',
    'upload',
  ]);
});

test('the password goes only to what signs the app, and is not in the command', () => {
  expect(namesWith((words) => words.includes('-i'))).toEqual(['signApk']);
  expect(wordsOf(all.signApk).join(' ')).not.toContain('password');
  // Without a file `apksigner` asks for it.
  const typed = wordsOf(jobs.signApk(images, '/keys', null, '/t/work'));
  expect(typed).toContain('-it');
  expect(typed.join(' ')).toContain('--ks-pass stdin');
});

test('what builds writes only in its own copy, and nothing else ever sees that one', () => {
  for (const name of ['install', 'buildPage', 'buildApk'] as const) {
    for (const mount of mountsOf(all[name])) expect(mount).toMatch(/src=\/t\/(build|store),/);
  }
  for (const name of ['signApk', 'takeWeb', 'signList', 'upload', 'tryUpload'] as const) {
    expect(mountsOf(all[name]).join()).not.toMatch(/\/t\/(build|store)/);
  }
  expect(mountsOf(all.signList)).toContain(
    'type=bind,src=/t/clean/scripts/android/sign.sh,dst=/sign.sh,readonly',
  );
});

test('after the app is signed and checked, nothing can change it any more', () => {
  for (const name of ['takeWeb', 'signList', 'upload', 'tryUpload'] as const) {
    const writing = mountsOf(all[name]).filter((mount) => !mount.endsWith(',readonly'));
    expect(writing.join()).not.toContain('/t/work');
  }
  expect(mountsOf(all.takeWeb)).toContain(
    'type=bind,src=/t/work/signed.apk,dst=/signed.apk,readonly',
  );
});

test('what uploads cannot change the program or the files', () => {
  for (const mount of mountsOf(all.upload)) expect(mount).toMatch(/,readonly$/);
  expect(all.upload.words).toContain('--env-file=/cloudflare.env');
  expect(all.tryUpload.words).toContain('--dry-run');
  expect(all.upload.words).not.toContain('--dry-run');
});

test('no package runs anything when it is installed', () => {
  expect(all.install.words).toContain('--ignore-scripts');
});

test('every container has as few rights as possible, and the image that we made', () => {
  for (const job of [...Object.values(all), makeKeys(images, '/keys')]) {
    const words = wordsOf(job);
    expect(words).toContain('--cap-drop=ALL');
    expect(words).toContain('--security-opt=no-new-privileges');
    expect(job.image).toMatch(/^sha256:/);
    expect(words.join(' ')).not.toMatch(/--privileged|docker\.sock/);
  }
});
