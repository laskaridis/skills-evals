/** Synthetic project and process environment for end-to-end tests of `main`. */

import type { TestContext } from 'vitest';
import path from 'node:path';
import { fakeCodex } from '../fake-clis.ts';
import { fakeTransport } from '../fake-transport.ts';
import { put, temporary, withPath } from '../helpers.ts';

/**
 * Prepares a project with a fake codex on PATH, a synthetic skill and a
 * `synthetic` suite of two cases, restoring the process environment after the test.
 * The cases `first` and `last` are written in reverse order, so tests can verify sorting.
 * Both share the prompt `prompt` and a single requirement with id `accurate`.
 */
export async function environment(t: TestContext) {
  const root = await temporary(t);
  const bin = await fakeCodex(root);
  const first = 'a-first';
  const last = 'z-last';
  const prompt = 'Improve';
  const oldHome = process.env.CODEX_HOME;
  const oldExit = process.exitCode;

  t.onTestFinished(() => {
    if (oldHome === undefined) {
      delete process.env.CODEX_HOME;
    } else {
      process.env.CODEX_HOME = oldHome;
    }

    process.exitCode = oldExit;
  });
  withPath(t, bin);
  process.env.CODEX_HOME = path.join(root, 'synthetic-auth');
  await put(root, 'skill/SKILL.md', '# Synthetic');

  for (const id of [last, first]) {
    await put(
      root,
      `evals/skills/synthetic/cases/${id}/fixtures/document.md`,
      'Old',
    );
    await put(root, `evals/skills/synthetic/cases/${id}/prompt.md`, prompt);
    await put(
      root,
      `evals/skills/synthetic/cases/${id}/expected.md`,
      '- [accurate] Accurate',
    );
  }

  return {
    root,
    bin,
    first,
    last,
    prompt,
    suite: path.join(root, 'evals/skills/synthetic'),
    args: ['synthetic', '--model', 'fake', '--skill', path.join(root, 'skill')],
    deps: { cwd: root, transport: fakeTransport() },
  };
}
