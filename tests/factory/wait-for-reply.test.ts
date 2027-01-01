import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Runs the real script with the real `gh --jq`. Only GitHub is replaced: a local server returns
// made-up comments, so nothing leaves this machine and no login is needed.
const script = '.agents/skills/factory/wait-for-reply.sh';
const hasGh = spawnSync('gh', ['--version']).status === 0;

type Comment = { author: { login: string }; body: string; createdViaEmail: boolean };
const comment = (login: string, body: string, createdViaEmail = false): Comment => ({
  author: { login },
  body,
  createdViaEmail,
});
const emailed = (body: string) => comment('made-up', body.replaceAll('\n', '\r\n'), true);
const onGitHub = (body: string) => comment('made-up', body);

const question = comment('github-actions', '<!-- factory:question -->\nHow far ahead?');
const quote = '\n\n> <!-- factory:question -->\n> How far ahead?\n>\n';
const wrote = 'On Sat, 26 Dec 2026, 12:41 github-actions[bot], ***@***.***>\nwrote:';
const signature = 'Made Up\nTel 000 000 0000';

const folder = mkdtempSync(join(tmpdir(), 'factory-gh-'));
let comments: Record<string, Comment[]> = {};
const server = createServer((request, response) => {
  const found = comments[request.url?.slice(1) ?? ''];
  const nodes = found?.map((node, index) => ({ ...node, fullDatabaseId: String(100 + index) }));
  response.writeHead(found ? 200 : 500, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ data: { repository: { issue: { comments: { nodes } } } } }));
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const realGh = spawnSync('sh', ['-c', 'command -v gh'], { encoding: 'utf8' }).stdout.trim();
  const { port } = server.address() as AddressInfo;
  writeFileSync(
    join(folder, 'gh'),
    `#!/usr/bin/env bash
case "$1 $2" in
  "repo view") echo made-up/game ;;
  "issue list") printf '%s\\n' $ISSUES ;;
  "api graphql") exec "${realGh}" api "http://127.0.0.1:${port}/$ISSUE" --jq "\${@: -1}" ;;
esac
`,
  );
  chmodSync(join(folder, 'gh'), 0o755);
});

afterAll(() => {
  server.close();
  rmSync(folder, { recursive: true });
});

function lookOnce(byIssue: Record<string, Comment[]>, issues = Object.keys(byIssue)) {
  comments = byIssue;
  const env = {
    ...process.env,
    PATH: `${folder}:${process.env.PATH}`,
    GH_TOKEN: 'made-up',
    ISSUES: issues.join(' '),
  };
  return new Promise<{ failed: boolean; stdout: string; stderr: string }>((resolve) => {
    execFile('bash', [script, '--once'], { env }, (error, stdout, stderr) =>
      resolve({ failed: error !== null, stdout, stderr }),
    );
  });
}

describe.skipIf(!hasGh && !process.env.CI)("reading the owner's answers", () => {
  it.each([
    ['English', `8 weeks.\n\n${wrote}${quote}`, '8 weeks.'],
    [
      'Dutch',
      `8 weken.\n\nOp za 26 dec 2026 om 12:41 schreef github-actions[bot] <\n***@***.***>:${quote}`,
      '8 weken.',
    ],
    [
      'Afrikaans',
      `8 weke.\n\nOp Sa. 26 Des. 2026 12:41 het github-actions[bot] <***@***.***>\ngeskryf:${quote}`,
      '8 weke.',
    ],
    [
      'no empty line above the quote',
      `8 weeks.\n24 hours.\n${wrote}${quote}`,
      '8 weeks.\n24 hours.',
    ],
    [
      'an answer that names the bot',
      `github-actions[bot] is right.\nOn Sat, github-actions[bot] wrote:${quote}`,
      'github-actions[bot] is right.',
    ],
    ['an unmarked signature', `Yes.\n\n${signature}\n\n${wrote}${quote}`, `Yes.\n\n${signature}`],
  ])('removes the quoted question: %s', async (_name, body, answer) => {
    const { stdout } = await lookOnce({ 1: [question, emailed(body)] });
    expect(stdout).toBe(`=== Answer on issue #1, comment 101 (emailed)\n${answer}\n`);
  });

  it('removes a standard signature and says so', async () => {
    const body = `Yes.\n-- \n${signature}\n\n${wrote}${quote}`;
    const { stdout } = await lookOnce({ 1: [question, emailed(body)] });
    expect(stdout).toBe('=== Answer on issue #1, comment 101 (emailed, signature cut)\nYes.\n');
  });

  it.each([
    ['answers between quotes', `${wrote}\n> Q1\n\nyes\n\n> Q2\n\nno`],
    ['answers below a signature', `See below.\n-- \n${signature}\n\n${wrote}\n> Q1\n\nyes\n\n> Q2`],
    [
      'an answer right below the sender',
      'Hi.\n\nOn Sat, github-actions[bot] wrote:\nI choose:\n> 8 weeks',
    ],
    ['only a quote', `${wrote}\n> How far ahead?`],
    ['only a signature', `-- \n${signature}`],
  ])('keeps the whole email when unsure: %s', async (_name, body) => {
    const { stdout } = await lookOnce({ 1: [question, emailed(body)] });
    expect(stdout).toBe(`=== Answer on issue #1, comment 101 (emailed)\n${body}\n`);
  });

  it('never changes a comment written on GitHub', async () => {
    const body = 'I mean:\n-- \ngithub-actions[bot] wrote:\n\n> 8 weeks';
    const { stdout } = await lookOnce({ 1: [question, onGitHub(body)] });
    expect(stdout).toBe(`=== Answer on issue #1, comment 101\n${body}\n`);
  });

  it('prints only what the owner wrote after the last question', async () => {
    const { stdout } = await lookOnce({
      1: [question, onGitHub('Old.'), question, comment('someone-else', 'No.'), onGitHub('New.')],
    });
    expect(stdout).toBe('=== Answer on issue #1, comment 104\nNew.\n');
  });

  it('fails when an issue cannot be read, but still prints the other answers', async () => {
    const alone = await lookOnce({}, ['2']);
    expect(alone).toMatchObject({ failed: true, stdout: '' });
    const both = await lookOnce({ 1: [question, onGitHub('Yes.')] }, ['1', '2']);
    expect(both).toMatchObject({ failed: false, stdout: expect.stringContaining('Yes.') });
    expect(both.stderr).toContain('issue #2');
  });
});
