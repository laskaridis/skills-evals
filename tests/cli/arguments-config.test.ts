import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { argumentsFor } from '../../src/lib/cli/arguments.ts';
import { CONFIG } from './config-fixture.ts';
import { put, temporary } from '../helpers.ts';

test('config file supplies settings and judge defaults follow them', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const options = argumentsFor(['plan'], root);

  // Then
  assert.equal(options.agent, 'claude');
  assert.equal(options.model, 'config-model');
  assert.equal(options.reasoning, 'low');

  assert.equal(options.judgeModel, 'config-model');
  assert.equal(options.judgeReasoning, 'low');

  assert.equal(options.skill, path.join(root, 'candidate/plan'));
});

test('CLI flags override the config file', async (t) => {
  // Given
  const root = await temporary(t);

  await put(
    root,
    'skills-evals.config.yml',
    `${CONFIG}\n  judge_model: config-judge\n  judge_reasoning: medium\n`,
  );

  // When
  const options = argumentsFor(
    [
      'plan',
      '--agent',
      'codex',
      '--model',
      'cli-model',
      '--reasoning',
      'xhigh',
      '--judge-model',
      'cli-judge',
      '--judge-reasoning',
      'minimal',
      '--skill',
      'other',
    ],
    root,
  );

  // Then
  assert.equal(options.agent, 'codex');
  assert.equal(options.model, 'cli-model');
  assert.equal(options.reasoning, 'xhigh');
  assert.equal(options.judgeModel, 'cli-judge');
  assert.equal(options.judgeReasoning, 'minimal');
  assert.equal(options.skill, path.join(root, 'other'));
});

test('no-skill flag overrides a config skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const options = argumentsFor(['plan', '--no-skill'], root);

  // Then
  assert.equal(options.noSkill, true);
  assert.equal(options.skill, '');
});

test('config flag reads an explicit file and resolves its skill directory', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'nested/custom.yml', CONFIG);

  // When
  const options = argumentsFor(['plan', '--config', file], root);

  // Then
  assert.equal(options.config, file);
  assert.equal(options.model, 'config-model');
  assert.equal(options.skill, path.join(root, 'nested/candidate/plan'));
});

test('config flag rejects a missing file, also when creating a case', async (t) => {
  // Given
  const root = await temporary(t);
  const file = path.join(root, 'missing.yml');

  // When
  const run = () =>
    argumentsFor(['plan', '--model', 'm', '--config', file], root);
  const create = () =>
    argumentsFor(['plan', '--case', 'x', '--create', '--config', file], root);

  // Then
  assert.throws(run, /Cannot read config file/);
  assert.throws(create, /Cannot read config file/);
});

test('config flag resolves a relative path against the project directory', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'custom.yml', CONFIG);

  // When
  const options = argumentsFor(['plan', '--config', 'custom.yml'], root);

  // Then
  assert.equal(options.config, file);
  assert.equal(options.model, 'config-model');
});

test('CLI model and reasoning set the judge defaults over the config file', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const options = argumentsFor(
    ['plan', '--model', 'cli-model', '--reasoning', 'xhigh'],
    root,
  );

  // Then
  assert.equal(options.model, 'cli-model');
  assert.equal(options.judgeModel, 'cli-model');

  assert.equal(options.reasoning, 'xhigh');
  assert.equal(options.judgeReasoning, 'xhigh');
});
