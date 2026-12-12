import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printSummary } from '../../src/lib/ui/run.ts';
import { capture, caseResult, verdict, useTerminal } from './helpers.ts';

useTerminal();

test('printSummary totals agent and judge tokens, taking the last usage per execution', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [
      caseResult('ok', 'pass', [verdict('a', 'pass')], {
        execution: {
          status: 'ok',
          calls: [
            {
              usage: [
                { input_tokens: 1, output_tokens: 1 },
                {
                  input_tokens: 4,
                  cache_creation_input_tokens: 1000,
                  cache_read_input_tokens: 500,
                  output_tokens: 1800,
                },
              ],
            },
          ],
        },
        judge: {
          status: 'ok',
          execution: { usage: [{ input_tokens: 2000, output_tokens: 200 }] },
        },
      }),
    ],
    calibration: {
      status: 'pass',
      controls: [
        {
          id: 'c',
          case: 'one',
          expected: {},
          status: 'pass',
          judge: {
            status: 'ok',
            execution: { usage: [{ input_tokens: 1000, output_tokens: 300 }] },
          },
        },
      ],
    },
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(
    lines.some((line) =>
      /tokens\s+agent 1\.5k in \/ 1\.8k out · judge 3\.0k in \/ 500 out/.test(
        line,
      ),
    ),
  );
});

test('printSummary omits the token line when no usage was reported', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'pass')])],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.every((line) => !line.includes('tokens')));
});

test('printSummary formats token counts in millions', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [
      caseResult('ok', 'pass', [verdict('a', 'pass')], {
        execution: {
          status: 'ok',
          calls: [{ usage: [{ input_tokens: 2_500_000, output_tokens: 10 }] }],
        },
      }),
    ],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => /agent 2\.50M in \/ 10 out/.test(line)));
});
