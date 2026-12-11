/**
 * Formats the comparison of a run with its baseline as terminal lines.
 *
 * @module
 */

import type { Comparison } from '../comparison.ts';
import { dim, icons, line, paint } from './terminal.ts';

/**
 * Returns one line per changed case channel or requirement, one per unchanged case, then lines for
 * removed, added and excluded cases and requirements and for comparison limitations.
 * Returns an empty list when the comparison has nothing to show.
 */
export function comparisonLines(comparison: Comparison) {
  const lines: string[] = [];
  const changed = comparison.changes.filter((c) => c.direction !== 'unchanged');
  const cases = [...new Set(comparison.changes.map((c) => c.case))];

  for (const name of cases) {
    const own = changed.filter((c) => c.case === name);

    if (!own.length) {
      lines.push(line(dim('●'), name, dim('unchanged')));
      continue;
    }

    for (const change of own) {
      const what = change.requirement
        ? `${change.requirement}`
        : change.channel;
      const text = `${what} ${change.before} → ${change.after}`;

      lines.push(line(' ', name, arrows[change.direction](text)));
    }
  }

  const label = (items: string[]) => items.join(', ');
  const ids = (items: Comparison['added_requirements']) =>
    label(items.map((r) => `${r.case}/${r.id}`));

  if (comparison.removed_cases.length) {
    lines.push(
      `  ${paint('red', `▼ removed cases: ${label(comparison.removed_cases)}`)}`,
    );
  }

  if (comparison.removed_requirements.length) {
    lines.push(
      `  ${paint('red', `▼ removed requirements: ${ids(comparison.removed_requirements)}`)}`,
    );
  }

  if (comparison.added_cases.length) {
    lines.push(
      `  ${paint('green', `▲ added cases: ${label(comparison.added_cases)}`)}`,
    );
  }

  if (comparison.added_requirements.length) {
    lines.push(
      `  ${paint('green', `▲ added requirements: ${ids(comparison.added_requirements)}`)}`,
    );
  }

  if (comparison.excluded_cases.length) {
    lines.push(
      `  ${paint('yellow', `◆ excluded cases: ${label(comparison.excluded_cases)}`)}`,
    );
  }

  for (const limitation of comparison.limitations) {
    lines.push(`  ${icons.warn()} ${paint('yellow', limitation)}`);
  }

  return lines;
}

const arrows: Record<string, (text: string) => string> = {
  improvement: (text) => paint('green', `▲ ${text}`),
  regression: (text) => paint('red', `▼ ${text}`),
  availability_change: (text) => paint('yellow', `◆ ${text}`),
};
