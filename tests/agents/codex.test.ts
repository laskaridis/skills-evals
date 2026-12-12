import { test } from 'vitest';
import assert from 'node:assert/strict';
import { codex } from '../../src/lib/agents/codex.ts';

test('codex trace parser retains raw usage, errors and final agent messages', () => {
  // Given
  const raw = [
    ' ',
    'bad',
    { type: 'thread.started', thread_id: 'session' },
    { type: 'turn.completed', usage: { input_tokens: 2 } },
    { type: 'turn.completed' },
    { type: 'item.completed' },
    { type: 'item.completed', item: { type: 'other' } },
    { type: 'item.completed', item: { type: 'agent_message', text: 'Answer' } },
    { type: 'error', message: 'failed' },
    { type: 'turn.failed' },
  ]
    .map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))
    .join('\n');

  // When
  const result = codex.parseTrace(raw);
  const empty = codex.parseTrace('');

  // Then
  assert.equal(result.session_id, 'session');
  assert.equal(result.completed, true);
  assert.equal(result.failed, true);
  assert.deepEqual(result.messages, ['Answer']);
  assert.deepEqual(result.usage, [{ input_tokens: 2 }, null]);
  assert.equal(result.errors.length, 2);
  assert.deepEqual(result.parse_errors, ['bad']);
  assert.equal(empty.session_id, null);
});
