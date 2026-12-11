/**
 * Interprets and renders a finished eval run: classifies infrastructure failures,
 * collects observed CLI settings and writes the Markdown report.
 *
 * @module
 */

import type { RunResults } from './results.ts';

/**
 * Collects the CLI settings observed for each case's agent calls and quality
 * judge, keyed by case ID. Unavailable settings are null.
 */
export function observedSettings(results: Pick<RunResults, 'cases'>) {
  return Object.fromEntries(
    results.cases.map((item) => [
      item.case,
      {
        agent: item.execution.calls.map(
          (call) => call.observed_settings ?? null,
        ),
        quality_judge: item.judge.execution?.observed_settings ?? null,
      },
    ]),
  );
}

/**
 * Returns true if the run failed to execute or grade. Quality failures and grader
 * disagreements do not count.
 */
export function infrastructureFailure(
  results: Pick<RunResults, 'cases' | 'calibration'>,
) {
  return (
    results.cases.some(
      (c) =>
        c.harness_error ||
        !['ok'].includes(c.execution.status) ||
        c.checks.status === 'error' ||
        !['ok', 'not_run'].includes(c.judge.status),
    ) ||
    results.calibration?.status === 'judge_error' ||
    results.calibration?.status === 'harness_error'
  );
}

/**
 * Renders the run as a Markdown report. Its links are relative, so save it in the
 * run's output directory.
 */
export function report(results: RunResults) {
  const lines = [
    `# ${results.skill} eval run`,
    '',
    `Run: ${results.run_id}`,
    '',
    ...(results.cancelled
      ? ['**Cancelled by SIGINT/SIGTERM; results are partial.**', '']
      : []),
    `Agent: ${results.settings.model} (${results.settings.reasoning}); judge: ${results.settings.judge_model} (${results.settings.judge_reasoning}).`,
    `CLI: ${results.settings.agent ?? 'codex'} ${results.settings.cli_version}; Node: ${results.settings.node_version}.`,
    results.settings.skill_mode === 'none'
      ? 'Skill: none (baseline run, skill not installed or invoked).'
      : `Skill SHA-256: \`${results.skill_hash}\`.`,
    ...(results.settings.checks_mode === 'skipped'
      ? ['Checks: skipped (--no-checks).']
      : []),
    '',
    '| Case | Execution | Checks | Judge execution | Requirements |',
    '|---|---|---|---|---|',
  ];

  for (const item of results.cases) {
    lines.push(
      `| [${item.case}](${item.case}/result.json) | ${item.execution.status} | ${item.checks.status} | ${item.judge.status} | ${item.judge.verdicts.map((f) => `${f.id}: ${f.status}`).join('; ')} |`,
    );
  }

  for (const item of results.cases) {
    lines.push(
      '',
      `## ${item.case}`,
      '',
      `[Final workspace](${item.case}/workspace.manifest.json) · [Agent response](${item.case}/agent/final.txt)`,
    );

    for (const call of item.execution.calls) {
      lines.push(
        '',
        `Agent: ${call.status}. [Execution](${item.case}/agent/execution.json) · [Trace](${item.case}/agent/trace.jsonl) · [stderr](${item.case}/agent/stderr.txt)`,
      );
    }

    if (item.judge.status !== 'not_run') {
      lines.push(
        '',
        `[Judge bundle](${item.case}/judge-quality/bundle.json) · [Judge response](${item.case}/judge-quality/final.txt) · [Judge execution](${item.case}/judge-quality/execution.json) · [Judge stderr](${item.case}/judge-quality/stderr.txt)`,
      );
    }

    for (const message of [item.harness_error, item.execution.error]) {
      if (message) {
        lines.push('', message);
      }
    }

    for (const failure of item.checks.failures) {
      lines.push('', `- Check: ${failure}`);
    }

    for (const f of item.judge.verdicts) {
      lines.push(
        '',
        `**${f.id}: ${f.status}**`,
        '',
        ...f.evidence.map((e) => `- ${e}`),
      );
    }
  }

  if (results.calibration) {
    lines.push(
      '',
      '## Judge calibration',
      '',
      `Status: ${results.calibration.status}.`,
    );

    if (results.calibration.reason) {
      lines.push('', results.calibration.reason);
    }

    for (const control of results.calibration.controls ?? []) {
      lines.push(
        '',
        `### ${control.id}: ${control.status}`,
        '',
        `[Evidence](calibration/${control.id}/bundle.json)`,
      );

      for (const [id, expected] of Object.entries(control.expected)) {
        lines.push(
          `- ${id}: expected ${expected}; observed ${control.judge.verdicts.find((f) => f.id === id)?.status ?? 'unavailable'}`,
        );
      }
    }
  }

  if (results.comparison) {
    const c = results.comparison;

    lines.push(
      '',
      '## Baseline comparison',
      '',
      '| Case | Channel / requirement | Previous | Current | Change |',
      '|---|---|---|---|---|',
      ...c.changes.map(
        (row) =>
          `| ${row.skill}/${row.case} | ${row.channel}${row.requirement ? ` / ${row.requirement}` : ''} | ${_cell(row.before)} | ${_cell(row.after)} | ${row.direction} |`,
      ),
    );

    for (const key of [
      'added_cases',
      'removed_cases',
      'excluded_cases',
      'added_requirements',
      'removed_requirements',
    ] as const) {
      for (const value of c[key]) {
        lines.push(
          '',
          `- ${key}: ${typeof value === 'string' ? value : `${value.skill}/${value.case}/${value.id}`}`,
        );
      }
    }

    lines.push('', ...c.limitations.map((l) => `- Limitation: ${l}`));
  }

  lines.push(
    '',
    'A completed experiment can contain quality failures or grader disagreements. Infrastructure failures use exit code 2. One run per case is exploratory; repeat before trusting marginal changes. No aggregate score or release gate.',
    '',
  );
  return lines.join('\n');
}

function _cell(value: unknown) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}
