/**
 * Prints the outcome of one case: execution, checks, requirements and harness errors.
 *
 * @module
 */

import type { CaseResult } from '../run/case.ts';
import type { JudgeResult } from '../judge/judging.ts';
import { firstLine, formatDuration, heading, icons, line } from './terminal.ts';

/** Prints a case under its own heading, listing failed checks and every requirement verdict. */
export function printCase(result: CaseResult) {
  const { execution, checks } = result;

  heading(result.case);

  if (execution.status !== 'not_run') {
    const durations = execution.calls
      .map((call) => call.duration_ms)
      .filter((ms): ms is number => typeof ms === 'number');
    const duration = durations.length
      ? formatDuration(durations.reduce((sum, ms) => sum + ms, 0))
      : '';

    if (execution.status === 'ok') {
      console.log(line(icons.ok(), 'executed', duration));
    } else {
      console.log(line(icons.fail(), 'executed', execution.status));
      console.log(line(icons.skip(), 'requirements', 'skipped'));
    }
  }

  if (execution.status === 'ok') {
    console.log(
      line(
        checks.status === 'pass'
          ? icons.ok()
          : checks.status === 'fail'
            ? icons.fail()
            : icons.skip(),
        'checks',
        checks.status,
      ),
    );

    for (const failure of checks.failures) {
      console.log(`      ${icons.fail()} ${firstLine(failure)}`);
    }

    for (const text of _requirementLines(result.judge)) {
      console.log(text);
    }
  }

  if (result.harness_error) {
    console.log(
      line(icons.fail(), 'harness error', firstLine(result.harness_error)),
    );
  }
}

function _requirementLines({ status, verdicts }: JudgeResult) {
  if (status !== 'ok') {
    return [line(icons.warn(), 'requirements', 'ungradable')];
  }

  if (verdicts.length === 0) {
    return [line(icons.skip(), 'requirements', 'none')];
  }

  const unavailable = verdicts.every((v) => v.status === 'ungradable');
  const passed = verdicts.filter((v) => v.status === 'pass').length;
  const lines = [
    line(
      unavailable
        ? icons.warn()
        : passed === verdicts.length
          ? icons.ok()
          : icons.fail(),
      'requirements',
      unavailable ? 'ungradable' : `${passed}/${verdicts.length}`,
    ),
  ];

  for (const verdict of verdicts) {
    const icon =
      verdict.status === 'pass'
        ? icons.ok()
        : verdict.status === 'fail'
          ? icons.fail()
          : icons.warn();

    lines.push(`      ${icon} ${verdict.id}`);
  }

  return lines;
}
