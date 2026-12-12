import { test } from 'vitest';
import assert from 'node:assert/strict';
import { parseChecklist } from '../../src/lib/cases/checklist.ts';

test('checklists retain stable IDs, continuation text and CRLF', () => {
  // Given
  const text = '\n- [one] First\r\n  next\r\n\tmore\n\n- [two] Last\n';

  // When
  const requirements = parseChecklist(text, 'expected.md');

  // Then
  assert.deepEqual(requirements, [
    { id: 'one', text: 'First\nnext\nmore' },
    { id: 'two', text: 'Last' },
  ]);
});

for (const [name, text] of Object.entries({
  missingText: '- [id]',
  whitespace: '- [id]   ',
  duplicate: '- [id] A\n- [id] B',
  heading: '# Title',
  orphan: '  text',
  bullet: '- ordinary',
  invalidId: '- [a.b] text',
  singleIndent: ' x',
})) {
  test(`checklist rejects ${name} with source and line`, () => {
    // Given
    const source = 'a-first/expected.md';

    // When
    const act = () => parseChecklist(text, source);

    // Then
    assert.throws(act, /a-first\/expected\.md:\d+:/);
  });
}
