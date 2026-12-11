/**
 * Shared setup for `invoke` tests: default options and a runner backed by a fake Codex CLI.
 *
 * @module
 */

import type { TestContext } from 'vitest';
import path from 'node:path';
import { fakeCodex } from './fake-clis.ts';
import { invoke } from '../src/lib/execution.ts';

/** Minimal valid execution options. */
export const OPTIONS = {
  model: 'agent',
  judgeModel: 'judge',
  reasoning: 'high',
  judgeReasoning: 'low',
};

/**
 * Runs `invoke` in `root` against a fake Codex whose body is `body`, with the fake
 * first on PATH for the duration of the test. Artifacts go to `root/call`.
 */
export async function invokeFakeCodex(
  t: TestContext,
  root: string,
  body: string,
  extra: { timeout?: number; signal?: AbortSignal } = {},
  prompt = 'Request',
) {
  const bin = await fakeCodex(root, body);
  const oldPath = process.env.PATH;

  t.onTestFinished(() => {
    process.env.PATH = oldPath;
  });
  process.env.PATH = `${bin}:${oldPath}`;

  return invoke(
    { ...OPTIONS, ...extra },
    root,
    root,
    path.join(root, 'call'),
    prompt,
  );
}
