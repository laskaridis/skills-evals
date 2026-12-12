import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture, finding, requirements } from '../helpers.ts';
import { fakeTransport } from '../fake-transport.ts';
import { judge } from '../../src/lib/judge/judging.ts';

const valid = finding();

async function _judgeVerbatimReply(
  t: Parameters<typeof fixture>[0],
  reply: unknown,
  graded = requirements,
) {
  const { root, options } = await fixture(t);
  const transport = fakeTransport({ rawJudge: JSON.stringify(reply) }, []);

  return judge(
    { ...options, transport },
    root,
    path.join(root, 'judge'),
    graded,
    { stage: 'final' },
  );
}

for (const status of ['pass', 'fail', 'ungradable']) {
  test(`judge contract accepts ${status} with evidence`, async (t) => {
    // Given
    const reply = finding(requirements, status);

    // When
    const result = await _judgeVerbatimReply(t, reply);

    // Then
    assert.equal(result.status, 'ok');
  });
}

for (const [name, value] of Object.entries({
  null: null,
  empty: {},
  additionalKey: { ...valid, extra: true },
  legacyClarification: { ...valid, additional_clarification: false },
  findingsType: { ...valid, findings: {} },
  missing: { ...valid, findings: [] },
  unexpected: { ...valid, findings: [{ ...valid.findings[0], id: 'other' }] },
  duplicate: { ...valid, findings: [valid.findings[0], valid.findings[0]] },
  extraFindingKey: {
    ...valid,
    findings: [{ ...valid.findings[0], extra: true }],
  },
  invalidStatus: {
    ...valid,
    findings: [{ ...valid.findings[0], status: 'good' }],
  },
  evidenceType: {
    ...valid,
    findings: [{ ...valid.findings[0], evidence: 'evidence' }],
  },
  evidenceEmpty: {
    ...valid,
    findings: [{ ...valid.findings[0], evidence: [] }],
  },
  evidenceWhitespace: {
    ...valid,
    findings: [{ ...valid.findings[0], evidence: [' '] }],
  },
})) {
  test(`judge contract rejects ${name}`, async (t) => {
    // When
    const result = await _judgeVerbatimReply(t, value);

    // Then
    assert.equal(result.status, 'invalid_response');
  });
}

test('judge rejects duplicate IDs even when total findings length matches', async (t) => {
  // Given
  const duplicated = {
    ...valid,
    findings: [valid.findings[0], valid.findings[0]],
  };
  const expanded = [...requirements, { id: 'another', text: 'Another' }];

  // When
  const result = await _judgeVerbatimReply(t, duplicated, expanded);

  // Then
  assert.equal(result.status, 'invalid_response');
});
