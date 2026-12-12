/**
 * Tests loading and validating the paths section of config files.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { put, temporary } from '../helpers.ts';
import { loadConfigFile } from '../../src/lib/config/config.ts';

test('config resolves every path relative to its file', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(
    root,
    'nested/skills-evals.config.yml',
    [
      'paths:',
      '  skills: ../my-skills',
      '  suites: suites',
      '  grading: /abs/grading',
    ].join('\n'),
  );

  // When
  const config = loadConfigFile(file, { required: true, paths: true });

  // Then
  assert.deepEqual(config, {
    execution: {},
    paths: {
      skills: path.join(root, 'my-skills'),
      suites: path.join(root, 'nested/suites'),
      grading: '/abs/grading',
    },
  });
});

for (const [name, content, error] of [
  [
    'a non-mapping paths',
    'paths: x\n',
    /must contain only execution and paths mappings/,
  ],
  [
    'an unknown paths key',
    'paths:\n  artifacts: x\n',
    /Unknown key paths\.artifacts in .*config\.yml; use skills, suites, grading/,
  ],
  [
    'an inherited property name as paths key',
    'paths:\n  constructor: x\n',
    /Unknown key paths\.constructor/,
  ],
  [
    'an empty path',
    'paths:\n  suites: ""\n',
    /paths\.suites in .*config\.yml must be a non-empty string/,
  ],
] as [string, string, RegExp][]) {
  test(`config with paths rejects ${name}`, async (t) => {
    // Given
    const root = await temporary(t);
    const file = await put(root, 'config.yml', content);

    // When
    const act = () => loadConfigFile(file, { required: false, paths: true });

    // Then
    assert.throws(act, error);
  });
}
