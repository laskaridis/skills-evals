import { test } from 'vitest';
import assert from 'node:assert/strict';
import { validateControls } from '../../src/lib/judge/declarations.ts';

const cases = [
  {
    id: 'basic',
    requirements: [
      { id: 'accurate', text: 'Accurate document.' },
      { id: 'complete', text: 'Complete document.' },
    ],
  },
];

const valid = {
  case: 'basic',
  description: 'Plausible but inaccurate.',
  default: 'pass',
  expect: { accurate: 'fail' },
};

const declaration = { version: 1, controls: { 'bad-output': valid } };

function _declare(control: Record<string, unknown>) {
  return { version: 1, controls: { 'bad-output': control } };
}

test('validateControls expands default and expect to a verdict for every criterion', () => {
  // Given
  const document = declaration;

  // When
  const declarations = validateControls(document, cases);

  // Then
  assert.deepEqual(declarations, [
    {
      id: 'bad-output',
      caseId: 'basic',
      description: 'Plausible but inaccurate.',
      expected: { accurate: 'fail', complete: 'pass' },
    },
  ]);
});

test('validateControls accepts a control without description or expect', () => {
  // Given
  const document = _declare({ case: 'basic', default: 'ungradable' });

  // When
  const declarations = validateControls(document, cases);

  // Then
  assert.deepEqual(declarations, [
    {
      id: 'bad-output',
      caseId: 'basic',
      expected: { accurate: 'ungradable', complete: 'ungradable' },
    },
  ]);
});

for (const [name, document] of Object.entries({
  notMap: [],
  missingVersion: { controls: declaration.controls },
  unsupportedVersion: { ...declaration, version: 2 },
  extraTopLevelKey: { ...declaration, extra: true },
  missingControls: { version: 1 },
  emptyControls: { version: 1, controls: {} },
  controlsList: { version: 1, controls: [valid] },
  unsafeId: { version: 1, controls: { 'bad.id': valid } },
  controlNotMap: _declare(null as any),
  missingCase: _declare({ ...valid, case: undefined }),
  unknownCase: _declare({ ...valid, case: 'unknown' }),
  unknownKey: _declare({ ...valid, extra: true }),
  descriptionType: _declare({ ...valid, description: 1 }),
  missingDefault: _declare({ ...valid, default: undefined }),
  invalidDefault: _declare({ ...valid, default: 'other' }),
  expectList: _declare({ ...valid, expect: ['accurate'] }),
  unknownCriterion: _declare({ ...valid, expect: { other: 'fail' } }),
  invalidStatus: _declare({ ...valid, expect: { accurate: 'other' } }),
})) {
  test(`validateControls rejects ${name}`, () => {
    // Given
    const input: unknown = document;

    // When
    const act = () => validateControls(input, cases);

    // Then
    assert.throws(act, /controls\.yml|control/i);
  });
}
