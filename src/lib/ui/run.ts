/**
 * Prints the header that opens a run and the summary, with its PASSED or FAILED verdict, that closes it.
 *
 * @module
 */

import type { RunResults } from '../results.ts';
import path from 'node:path';
import { infrastructureFailure } from '../reporting.ts';
import { comparisonLines } from './comparison.ts';
import { dim, formatDuration, heading, icons, paint } from './terminal.ts';
import { tokenSummary } from './tokens.ts';

/** Prints the skill, agent, model and judge settings of a run and the directory holding its artifacts. */
export function printHeader(
  results: Pick<RunResults, 'skill' | 'settings'>,
  directory: string,
) {
  const {
    agent,
    skill_mode,
    checks_mode,
    model,
    judge_model,
    judge_reasoning,
  } = results.settings;
  const baseline = skill_mode === 'none' ? ' · no skill' : '';
  const noChecks = checks_mode === 'skipped' ? ' · no checks' : '';

  console.log(
    `${paint(['bold', 'cyan'], '▶')} ${paint('bold', results.skill)}  ${agent ?? 'codex'} · ${model}${baseline}${noChecks}`,
  );
  console.log(dim(`  judge ${judge_model} · reasoning ${judge_reasoning}`));
  console.log(dim(`  artifacts  ${directory}`));
}

/**
 * Prints the baseline comparison, if any, then the verdict with case counts, calibration, elapsed
 * time, token use and the report path. The verdict is FAILED when any case failed or errored, when
 * calibration failed, or on an infrastructure failure.
 */
export function printSummary(
  results: RunResults,
  directory: string,
  elapsedMs: number,
) {
  let passed = 0;
  let failed = 0;
  let errored = 0;

  for (const c of results.cases) {
    if (
      c.checks.status === 'fail' ||
      c.judge.verdicts.some((v) => v.status === 'fail')
    ) {
      failed++;
    } else if (
      c.execution.status === 'ok' &&
      ['pass', 'skipped'].includes(c.checks.status) &&
      c.judge.verdicts.length > 0 &&
      c.judge.verdicts.every((v) => v.status === 'pass')
    ) {
      passed++;
    } else {
      errored++;
    }
  }

  const calibration = results.calibration;
  const calibrationBad =
    !!calibration &&
    calibration.status !== 'pass' &&
    calibration.status !== 'unavailable';
  const parts = [
    `${icons.ok()} ${passed} passed`,
    `${failed ? icons.fail() : dim('✖')} ${failed} failed`,
  ];

  if (errored > 0) {
    parts.push(`${icons.warn()} ${errored} errored`);
  }

  if (calibration && calibration.status !== 'unavailable') {
    parts.push(`calibration ${calibrationBad ? icons.fail() : icons.ok()}`);
  }

  parts.push(formatDuration(elapsedMs));

  const comparison = results.comparison
    ? comparisonLines(results.comparison)
    : [];

  if (comparison.length > 0) {
    heading('compared with baseline');

    for (const text of comparison) {
      console.log(text);
    }
  }

  const bad =
    failed > 0 ||
    errored > 0 ||
    calibrationBad ||
    infrastructureFailure(results);

  console.log(`\n${dim('─'.repeat(58))}`);
  console.log(
    `${paint(['bold', bad ? 'red' : 'green'], bad ? 'FAILED' : 'PASSED')}  ${parts.join(dim(' · '))}`,
  );
  const tokens = [
    tokenSummary(
      'agent',
      results.cases.flatMap((c) => c.execution.calls),
    ),
    tokenSummary('judge', [
      ...results.cases.map((c) => c.judge.execution),
      ...(results.calibration?.controls ?? []).map((c) => c.judge.execution),
    ]),
  ].filter((text) => text !== null);

  if (tokens.length) {
    console.log(dim(`  tokens  ${tokens.join(' · ')}`));
  }

  console.log(dim(`  report  ${path.join(directory, 'report.md')}`));
}
