import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { argumentsFor } from '../../src/lib/cli/arguments.ts';
import { EVALS, put, temporary } from '../helpers.ts';

test('paths default to skills/ and evals/skills/ in the project directory', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--model', 'm'], root);

  // Then
  assert.equal(options.skillsDir, path.join(root, 'skills'));
  assert.equal(options.suitesDir, path.join(root, 'evals/skills'));
  assert.equal(options.skill, path.join(root, 'skills/plan'));
  assert.equal(options.grading, path.join(EVALS, 'grading'));
});

test('project config paths relocate skills, suites, grading and the suite config', async (t) => {
  // Given
  const root = await temporary(t);

  await put(
    root,
    'skills-evals.config.yml',
    'paths:\n  skills: agent/skills\n  suites: tests/suites\n  grading: my-grading\n',
  );
  await put(
    root,
    'tests/suites/plan/config.yml',
    'execution:\n  agent_model: suite-model\n',
  );

  // When
  const options = argumentsFor(['plan'], root);

  // Then
  assert.equal(options.skill, path.join(root, 'agent/skills/plan'));
  assert.equal(options.suitesDir, path.join(root, 'tests/suites'));
  assert.equal(options.grading, path.join(root, 'my-grading'));
  assert.equal(options.model, 'suite-model');
});

test('config flag paths override the project config paths', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'ci/custom.yml', 'paths:\n  suites: suites\n');

  await put(
    root,
    'skills-evals.config.yml',
    'paths:\n  skills: s\n  suites: x\n',
  );

  // When
  const options = argumentsFor(
    ['plan', '--model', 'm', '--config', file],
    root,
  );

  // Then
  assert.equal(options.suitesDir, path.join(root, 'ci/suites'));
  assert.equal(options.skillsDir, path.join(root, 's'));
});

test('path flags override all config files and resolve against the project directory', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'custom.yml', 'paths:\n  suites: a\n');

  await put(root, 'skills-evals.config.yml', 'paths:\n  skills: b\n');

  // When
  const options = argumentsFor(
    [
      'plan',
      '--model',
      'm',
      '--config',
      file,
      '--skills-dir',
      'my/skills',
      '--suites-dir',
      'my/suites',
      '--grading-dir',
      'my/grading',
    ],
    root,
  );

  // Then
  assert.equal(options.skill, path.join(root, 'my/skills/plan'));
  assert.equal(options.suitesDir, path.join(root, 'my/suites'));
  assert.equal(options.grading, path.join(root, 'my/grading'));
});

for (const flag of ['--skills-dir', '--suites-dir', '--grading-dir']) {
  test(`${flag} requires a value`, async (t) => {
    // Given
    const root = await temporary(t);

    // When
    const act = () => argumentsFor(['plan', '--model', 'm', flag], root);

    // Then
    assert.throws(act, new RegExp(`option .${flag} <dir>. argument missing`));
  });
}

test('suite config cannot set paths', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'evals/skills/plan/config.yml', 'paths:\n  skills: x\n');

  // When
  const act = () => argumentsFor(['plan', '--model', 'm'], root);

  // Then
  assert.throws(act, /must contain only execution mappings/);
});
