/**
 * Tests loading and validating config files: execution settings and paths.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { put, temporary } from './helpers.ts';
import { loadConfigFile } from '../src/lib/config.ts';

test('config maps every execution key to its run option', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(
    root,
    'config.yml',
    [
      'execution:',
      '  agent: claude',
      '  agent_model: agent-model',
      '  agent_reasoning: low',
      '  judge_model: judge-model',
      '  judge_reasoning: medium',
      '  skill_dir: ../candidate',
    ].join('\n'),
  );

  // When
  const config = loadConfigFile(file, { required: true }).execution;

  // Then
  assert.deepEqual(config, {
    agent: 'claude',
    model: 'agent-model',
    reasoning: 'low',
    judgeModel: 'judge-model',
    judgeReasoning: 'medium',
    skill: path.resolve(root, '../candidate'),
  });
});

test('config sets nothing when an optional file is missing', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const config = loadConfigFile(path.join(root, 'config.yml'), {
    required: false,
  });

  // Then
  assert.deepEqual(config, { execution: {}, paths: {} });
});

for (const [name, content] of [
  ['an empty file', ''],
  ['a commented-out file', '# execution:\n#   agent: claude\n'],
  ['an empty execution', 'execution:\n  # agent: claude\n'],
  ['empty execution and paths', 'execution:\npaths:\n'],
]) {
  test(`config sets nothing for ${name}`, async (t) => {
    // Given
    const root = await temporary(t);
    const file = await put(root, 'config.yml', content);

    // When
    const config = loadConfigFile(file, { required: true, paths: true });

    // Then
    assert.deepEqual(config, { execution: {}, paths: {} });
  });
}

test('config rejects a missing required file', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const act = () =>
    loadConfigFile(path.join(root, 'config.yml'), { required: true });

  // Then
  assert.throws(act, /Cannot read config file .*config\.yml/);
});

test('config rejects invalid YAML', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'config.yml', 'execution: [unclosed');

  // When
  const act = () => loadConfigFile(file, { required: false });

  // Then
  assert.throws(act, /Invalid YAML in .*config\.yml/);
});

for (const [name, content, error] of [
  [
    'an unknown top-level key',
    'execution:\nother: 1\n',
    /must contain only execution mappings/,
  ],
  [
    'a non-mapping execution',
    'execution: claude\n',
    /must contain only execution mappings/,
  ],
  [
    'a non-mapping document',
    'claude\n',
    /must contain only execution mappings/,
  ],
  [
    'paths where they are not allowed',
    'paths:\n  skills: x\n',
    /must contain only execution mappings/,
  ],
  [
    'an unknown execution key',
    'execution:\n  model: x\n',
    /Unknown key execution\.model in .*config\.yml; use agent, agent_model/,
  ],
  [
    'an inherited property name as key',
    'execution:\n  constructor: x\n',
    /Unknown key execution\.constructor in .*config\.yml/,
  ],
  [
    'another inherited property name as key',
    'execution:\n  toString: x\n',
    /Unknown key execution\.toString in .*config\.yml/,
  ],
  [
    'a non-string value',
    'execution:\n  agent_model: 5\n',
    /execution\.agent_model in .*config\.yml must be a non-empty string/,
  ],
  [
    'an empty value',
    'execution:\n  judge_model: " "\n',
    /execution\.judge_model in .*config\.yml must be a non-empty string/,
  ],
  [
    'an unknown agent',
    'execution:\n  agent: other\n',
    /Unknown execution\.agent in .*config\.yml: other; use codex, claude/,
  ],
] as [string, string, RegExp][]) {
  test(`config rejects ${name}`, async (t) => {
    // Given
    const root = await temporary(t);
    const file = await put(root, 'config.yml', content);

    // When
    const act = () => loadConfigFile(file, { required: false });

    // Then
    assert.throws(act, error);
  });
}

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
