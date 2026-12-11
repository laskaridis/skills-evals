/** Synthetic project and process environment for end-to-end tests of `main`. */

import type { TestContext } from 'vitest';
import path from 'node:path';
import { fakeCodex } from './fake-clis.ts';
import { fakeTransport } from './fake-transport.ts';
import { put, temporary } from './helpers.ts';

/**
 * Prepares a project with a fake codex on PATH, a synthetic skill and a
 * `synthetic` suite of two cases, restoring the process environment after the test.
 */
export async function environment(t: TestContext) {
  const root = await temporary(t);
  const bin = await fakeCodex(root);
  const oldPath = process.env.PATH;
  const oldHome = process.env.CODEX_HOME;
  const oldExit = process.exitCode;

  t.onTestFinished(() => {
    process.env.PATH = oldPath;

    if (oldHome === undefined) {
      delete process.env.CODEX_HOME;
    } else {
      process.env.CODEX_HOME = oldHome;
    }

    process.exitCode = oldExit;
  });
  process.env.PATH = `${bin}:${oldPath}`;
  process.env.CODEX_HOME = path.join(root, 'synthetic-auth');
  await put(root, 'skill/SKILL.md', '# Synthetic');

  for (const id of ['z-last', 'a-first']) {
    await put(
      root,
      `evals/skills/synthetic/cases/${id}/fixtures/document.md`,
      'Old',
    );
    await put(root, `evals/skills/synthetic/cases/${id}/prompt.md`, 'Improve');
    await put(
      root,
      `evals/skills/synthetic/cases/${id}/expected.md`,
      '- [accurate] Accurate',
    );
  }

  return {
    root,
    bin,
    suite: path.join(root, 'evals/skills/synthetic'),
    args: ['synthetic', '--model', 'fake', '--skill', path.join(root, 'skill')],
    deps: { cwd: root, transport: fakeTransport() },
  };
}
