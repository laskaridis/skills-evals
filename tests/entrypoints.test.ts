import { test, vi } from 'vitest';
import assert from 'node:assert/strict';

// Imports `module` fresh with `args` as the process arguments.
async function importWith(
  t: import('vitest').TestContext,
  module: string,
  args: string[],
) {
  const oldArgs = process.argv;
  const oldExit = process.exitCode;

  t.onTestFinished(() => {
    process.argv = oldArgs;
    process.exitCode = oldExit;
    vi.resetModules();
  });
  process.argv = [process.execPath, 'skills-evals', ...args];
  vi.resetModules();
  await import(module);

  return { oldExit };
}

for (const args of [['--help'], ['--self-test']]) {
  test(`bin entry handles ${args[0]}`, async (t) => {
    // Given
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    t.onTestFinished(() => {
      log.mockRestore();
      error.mockRestore();
    });

    // When
    const { oldExit } = await importWith(t, '../src/bin.ts', ['plan', ...args]);

    // Then
    assert.equal(process.exitCode, args[0] === '--help' ? oldExit : 2);
  });
}

for (const module of ['../src/lib/cli.ts', '../src/index.ts']) {
  test(`importing ${module} has no CLI effects`, async (t) => {
    // Given
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    t.onTestFinished(() => log.mockRestore());

    // When
    await importWith(t, module, ['--help']);

    // Then
    assert.equal(log.mock.calls.length, 0);
  });
}
