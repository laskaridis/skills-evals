import { test } from 'vitest';
import assert from 'node:assert/strict';
import { getAgent } from '../../src/lib/agents/registry.ts';

test('unknown agents are rejected', () => {
  // When
  const act = () => getAgent('nope' as any);

  // Then
  assert.throws(act, /Unknown agent: nope/);
});
