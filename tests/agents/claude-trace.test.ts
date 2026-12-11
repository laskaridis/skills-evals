import { test } from 'vitest';
import assert from 'node:assert/strict';
import { claude } from '../../src/lib/agents/claude.ts';

const jsonl = (events: unknown[]) =>
  events.map((event) => JSON.stringify(event)).join('\n');

test('claude trace parser reads init, messages, usage and the final result', () => {
  // Given
  const raw = jsonl([
    {
      type: 'system',
      subtype: 'init',
      session_id: 's',
      model: 'm',
      permissionMode: 'bypassPermissions',
    },
    {
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: 'Hello' },
          { type: 'tool_use', name: 'Read' },
        ],
      },
    },
    {
      type: 'result',
      is_error: false,
      session_id: 's',
      usage: { input_tokens: 3 },
      result: 'Done',
    },
  ]);

  // When
  const trace = claude.parseTrace(raw);

  // Then
  assert.equal(trace.session_id, 's');
  assert.equal(trace.completed, true);
  assert.equal(trace.failed, false);
  assert.deepEqual(trace.usage, [{ input_tokens: 3 }]);
  assert.deepEqual(trace.messages, ['Hello']);
  assert.equal(trace.final, 'Done');
  assert.deepEqual(trace.init, {
    model: 'm',
    permissionMode: 'bypassPermissions',
  });
});

test('claude trace parser prefers structured output as the final response', () => {
  // Given
  const raw = jsonl([
    {
      type: 'result',
      is_error: false,
      result: 'ignored',
      structured_output: { findings: [] },
    },
  ]);

  // When
  const trace = claude.parseTrace(raw);

  // Then
  assert.equal(trace.final, '{"findings":[]}');
});

for (const [name, raw, completed, failed, parseErrors] of [
  ['error result', jsonl([{ type: 'result', is_error: true }]), true, true, 0],
  [
    'missing result',
    jsonl([{ type: 'system', subtype: 'init' }]),
    false,
    false,
    0,
  ],
  ['malformed line', 'not json', false, false, 1],
] as const) {
  test(`claude trace parser handles ${name}`, () => {
    // When
    const trace = claude.parseTrace(raw);

    // Then
    assert.equal(trace.completed, completed);
    assert.equal(trace.failed, failed);
    assert.equal(trace.parse_errors.length, parseErrors);
  });
}

test('claude trace parser tolerates assistant messages without content', () => {
  // Given
  const raw = jsonl([{ type: 'assistant', message: {} }]);

  // When
  const trace = claude.parseTrace(raw);

  // Then
  assert.deepEqual(trace.messages, []);
});
