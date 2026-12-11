import { test } from 'vitest';
import assert from 'node:assert/strict';
import { validateControls } from '../src/lib/control-declarations.ts';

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

function declare(control: Record<string, unknown>) {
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
  const document = declare({ case: 'basic', default: 'ungradable' });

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
  controlNotMap: declare(null as any),
  missingCase: declare({ ...valid, case: undefined }),
  unknownCase: declare({ ...valid, case: 'unknown' }),
  unknownKey: declare({ ...valid, extra: true }),
  descriptionType: declare({ ...valid, description: 1 }),
  missingDefault: declare({ ...valid, default: undefined }),
  invalidDefault: declare({ ...valid, default: 'other' }),
  expectList: declare({ ...valid, expect: ['accurate'] }),
  unknownCriterion: declare({ ...valid, expect: { other: 'fail' } }),
  invalidStatus: declare({ ...valid, expect: { accurate: 'other' } }),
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
