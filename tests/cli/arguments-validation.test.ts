import { test } from 'vitest';
import assert from 'node:assert/strict';
import { argumentsFor } from '../../src/lib/cli/arguments.ts';
import { put, temporary } from '../helpers.ts';

for (const flag of ['--case', '--skill', '--reasoning', '--skills-dir']) {
  for (const value of ['', '   ', '\t\n']) {
    test(`${flag} rejects the blank value ${JSON.stringify(value)}`, async (t) => {
      // Given
      const root = await temporary(t);

      // When
      const act = () =>
        argumentsFor(['plan', '--model', 'm', flag, value], root);

      // Then
      assert.throws(act, /Value is missing/);
    });
  }
}

test('flag values are trimmed', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(
    ['plan', '--model', '  m  ', '--case', ' c '],
    root,
  );

  // Then
  assert.equal(options.model, 'm');
  assert.equal(options.case, 'c');
});

for (const args of [
  [],
  ['plan'],
  ['../unsafe', '--model', 'x'],
  ['plan', '--model'],
  ['plan', '--model', '--help'],
  ['--unknown'],
  ['--self-test'],
  ['plan', '--self-test'],
]) {
  test(`arguments reject ${args.join(' ') || 'empty'}`, async (t) => {
    // Given
    const root = await temporary(t);

    // When
    const act = () => argumentsFor(args, root);

    // Then
    assert.throws(act);
  });
}

test('model is required from the CLI or the config file', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', 'execution:\n  agent: claude\n');

  // When
  const act = () => argumentsFor(['plan'], root);

  // Then
  assert.throws(act, {
    message:
      '--model is required (or execution.agent_model in a config file); use --help',
  });
});
