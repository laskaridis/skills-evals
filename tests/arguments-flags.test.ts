import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { argumentsFor } from '../src/lib/arguments.ts';
import { getAgent } from '../src/lib/agents.ts';
import { temporary } from './helpers.ts';

test('arguments resolve defaults and all supported overrides', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const a = argumentsFor(['plan', '--model', 'agent'], root);
  const b = argumentsFor(
    [
      'plan',
      '--model',
      'a',
      '--judge-model',
      'b',
      '--reasoning',
      'low',
      '--judge-reasoning',
      'medium',
      '--skill',
      'candidate',
      '--compare',
      'baseline.json',
      '--case',
      'complete',
      '--calibrate',
    ],
    root,
  );
  const help = argumentsFor(['--help'], root);

  // Then
  assert.equal(a.judgeModel, 'agent');
  assert.equal(a.reasoning, 'high');
  assert.equal(a.judgeReasoning, 'high');
  assert.equal(a.skill, path.join(root, 'skills/plan'));

  assert.equal(b.skill, path.join(root, 'candidate'));
  assert.equal(b.compare, path.join(root, 'baseline.json'));
  assert.equal(b.case, 'complete');
  assert.equal(b.calibrate, true);
  assert.equal(b.judgeReasoning, 'medium');

  assert.equal(help.help, true);
});

test('flags accept the --flag=value form', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--model=m', '--case=c'], root);

  // Then
  assert.equal(options.model, 'm');
  assert.equal(options.case, 'c');
});

test('no-skill flag selects a suite without resolving a skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(
    ['plan', '--model', 'agent', '--no-skill'],
    root,
  );

  // Then
  assert.equal(options.noSkill, true);
  assert.equal(options.skillName, 'plan');
  assert.equal(options.skill, '');
});

test('no-skill flag cannot be combined with a skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const act = () =>
    argumentsFor(
      ['plan', '--model', 'a', '--no-skill', '--skill', 'candidate'],
      root,
    );

  // Then
  assert.throws(act, /--no-skill and --skill are mutually exclusive/);
});

test('no-checks flag skips the suite checks and keeps the skill', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(
    ['plan', '--model', 'agent', '--no-checks'],
    root,
  );
  const defaults = argumentsFor(['plan', '--model', 'agent'], root);

  // Then
  assert.equal(options.noChecks, true);
  assert.equal(options.skill, path.join(root, 'skills/plan'));

  assert.ok(!defaults.noChecks);
});

test('create flag needs a case but no model', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--case', 'x', '--create'], root);
  const act = () => argumentsFor(['plan', '--create'], root);

  // Then
  assert.equal(options.create, true);
  assert.equal(options.case, 'x');
  assert.throws(act, /--case/);
});

test('codex remains the default agent and keeps its skill layout', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--model', 'm'], root);
  const agent = getAgent(options.agent);

  // Then
  assert.equal(options.agent, 'codex');
  assert.equal(agent.skillDir, '.agents/skills');
  assert.match(agent.skillPrompt('plan', 'Task'), /^\$plan\n/);
});

test('--agent is parsed and validated', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const claude = argumentsFor(
    ['plan', '--model', 'm', '--agent', 'claude'],
    root,
  );
  const invalid = () =>
    argumentsFor(['plan', '--model', 'm', '--agent', 'x'], root);
  const missing = () => argumentsFor(['plan', '--model', 'm', '--agent'], root);

  // Then
  assert.equal(claude.agent, 'claude');
  assert.throws(invalid, /argument .x. is invalid/);
  assert.throws(missing, /--agent <agent>/);
});
