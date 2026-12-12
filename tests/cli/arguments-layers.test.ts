import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { argumentsFor } from '../../src/lib/cli/arguments.ts';
import { CONFIG } from './config-fixture.ts';
import { put, temporary } from '../helpers.ts';

test('root config skill directory must match the suite name', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'skills-evals.config.yml', CONFIG);

  await put(
    root,
    'evals/skills/review/config.yml',
    'execution:\n  agent: codex\n',
  );

  // When
  const act = () => argumentsFor(['review'], root);

  // Then
  assert.throws(act, {
    message: `execution.skill_dir in ${file} points to 'plan' but the suite is 'review'; use --skill or --no-skill`,
  });
});

test('skill flags bypass a mismatched root config skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const baseline = argumentsFor(['review', '--no-skill'], root);
  const explicit = argumentsFor(['review', '--skill', 'other/review'], root);

  // Then
  assert.equal(baseline.skill, '');
  assert.equal(explicit.skill, path.join(root, 'other/review'));
});

test('suite config skill directory overrides a mismatched root one', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);
  await put(
    root,
    'evals/skills/review/config.yml',
    'execution:\n  skill_dir: ../../../other\n',
  );

  // When
  const options = argumentsFor(['review'], root);

  // Then
  assert.equal(options.skill, path.join(root, 'other'));
});

test('suite config overrides the root config per key', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);
  await put(
    root,
    'evals/skills/plan/config.yml',
    'execution:\n  agent_model: suite-model\n  skill_dir: ../../../plan-v2\n',
  );

  // When
  const options = argumentsFor(['plan'], root);

  // Then
  assert.equal(options.model, 'suite-model');
  assert.equal(options.judgeModel, 'suite-model');

  assert.equal(options.agent, 'claude');
  assert.equal(options.reasoning, 'low');

  assert.equal(options.skill, path.join(root, 'plan-v2'));
});

test('config flag overrides the suite and root configs and flags override all', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(
    root,
    'custom.yml',
    'execution:\n  agent_model: file-model\n  judge_model: file-judge\n  skill_dir: any-name\n',
  );

  await put(
    root,
    'skills-evals.config.yml',
    `${CONFIG}\n  judge_reasoning: medium\n`,
  );
  await put(
    root,
    'evals/skills/plan/config.yml',
    'execution:\n  agent_model: suite-model\n  agent_reasoning: xhigh\n',
  );

  // When
  const layered = argumentsFor(['plan', '--config', file], root);
  const flagged = argumentsFor(
    [
      'plan',
      '--config',
      file,
      '--model',
      'cli-model',
      '--reasoning',
      'minimal',
    ],
    root,
  );

  // Then
  assert.equal(layered.model, 'file-model');
  assert.equal(layered.judgeModel, 'file-judge');
  assert.equal(layered.reasoning, 'xhigh');
  assert.equal(layered.judgeReasoning, 'medium');
  assert.equal(layered.agent, 'claude');
  assert.equal(layered.skill, path.join(root, 'any-name'));

  assert.equal(flagged.model, 'cli-model');
  assert.equal(flagged.judgeModel, 'file-judge');
  assert.equal(flagged.reasoning, 'minimal');
  assert.equal(flagged.judgeReasoning, 'medium');
});

test('an invalid suite config fails, also when creating a case', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'evals/skills/plan/config.yml', 'execution: [');

  // When
  const run = () => argumentsFor(['plan', '--model', 'm'], root);
  const create = () => argumentsFor(['plan', '--case', 'x', '--create'], root);

  // Then
  assert.throws(run, { message: new RegExp(`^Invalid YAML in ${file}`) });
  assert.throws(create, { message: new RegExp(`^Invalid YAML in ${file}`) });
});
