import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printHeader } from '../../src/lib/ui/run.ts';
import { capture, useTerminal } from './helpers.ts';

useTerminal();

test('printHeader shows skill, agent, model, judge and artifacts', () => {
  // Given
  const lines = capture();
  const results: any = {
    skill: 'plan',
    settings: {
      agent: 'claude',
      model: 'opus',
      judge_model: 'sonnet',
      judge_reasoning: 'high',
    },
  };

  // When
  printHeader(results, '/tmp/run');

  // Then
  assert.equal(lines.length, 3);
  assert.match(lines[0], /▶ plan\s+claude · opus/);
  assert.match(lines[1], /judge sonnet · reasoning high/);
  assert.match(lines[2], /artifacts\s+\/tmp\/run/);
});

test('printHeader defaults the agent to codex', () => {
  // Given
  const lines = capture();
  const results: any = {
    skill: 'plan',
    settings: { model: 'gpt', judge_model: 'sonnet', judge_reasoning: 'low' },
  };

  // When
  printHeader(results, '/tmp/run');

  // Then
  assert.match(lines[0], /▶ plan\s+codex · gpt/);
});

test('printHeader identifies a no-skill run', () => {
  // Given
  const lines = capture();
  const results: any = {
    skill: 'plan',
    settings: {
      agent: 'codex',
      skill_mode: 'none',
      model: 'gpt',
      judge_model: 'sonnet',
      judge_reasoning: 'low',
    },
  };

  // When
  printHeader(results, '/tmp/run');

  // Then
  assert.match(lines[0], /▶ plan\s+codex · gpt · no skill$/);
});

test('printHeader identifies a no-checks run', () => {
  // Given
  const lines = capture();
  const results: any = {
    skill: 'plan',
    settings: {
      agent: 'codex',
      checks_mode: 'skipped',
      model: 'gpt',
      judge_model: 'sonnet',
      judge_reasoning: 'low',
    },
  };

  // When
  printHeader(results, '/tmp/run');

  // Then
  assert.match(lines[0], /▶ plan\s+codex · gpt · no checks$/);
});

test('printHeader identifies a run without the skill or the checks', () => {
  // Given
  const lines = capture();
  const results: any = {
    skill: 'plan',
    settings: {
      agent: 'codex',
      skill_mode: 'none',
      checks_mode: 'skipped',
      model: 'gpt',
      judge_model: 'sonnet',
      judge_reasoning: 'low',
    },
  };

  // When
  printHeader(results, '/tmp/run');

  // Then
  assert.match(lines[0], /▶ plan\s+codex · gpt · no skill · no checks$/);
});
