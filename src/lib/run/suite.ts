/**
 * Runs a prepared suite: its selected cases, then judge calibration.
 *
 * @module
 */
import type { CaseDefinition } from '../cases/cases.ts';
import type { Control } from '../judge/controls.ts';
import type { RunOptions } from '../cli/arguments.ts';
import type { RunResults } from '../results/results.ts';
import { calibrate } from '../judge/calibration.ts';
import { runCase } from './case.ts';
import { printCalibration } from '../ui/calibration.ts';
import { printCase } from '../ui/case.ts';
import { busy } from '../ui/spinner.ts';

/**
 * Runs the selected cases (then calibration) into `results`, persisting after
 * each step. Never touches `process`: signals and exit codes belong to the
 * caller. Stops starting new work once `options.signal` is aborted.
 * @param run The options, runtime and run directories, loaded cases and
 * controls (`null` when not calibrating), the results to fill and the
 * function that persists them.
 */
export async function runSuite({
  options,
  runtime,
  directory,
  cases,
  controls,
  results,
  persist,
}: SuiteRun): Promise<void> {
  const cancelled = () => options.signal?.aborted ?? false;

  for (const item of cases.filter(
    (c) => !options.case || c.id === options.case,
  )) {
    if (cancelled()) {
      break;
    }

    const result = await busy(item.id, () =>
      runCase(options, runtime, directory, item),
    );

    results.cases.push(result);
    printCase(result);
    await persist();
  }

  if (options.calibrate && !cancelled()) {
    const selected =
      controls && options.case
        ? controls.filter((c) => c.caseId === options.case)
        : controls;

    results.calibration =
      selected && options.case && selected.length === 0
        ? {
            status: 'unavailable',
            reason: `No judge controls for case ${options.case}.`,
          }
        : await busy('calibration', () =>
            calibrate(options, runtime, directory, cases, selected),
          );
    printCalibration(results.calibration);
  }

  results.cancelled = cancelled() || undefined;
  await persist();
}

interface SuiteRun {
  options: RunOptions;
  runtime: string;
  directory: string;
  cases: CaseDefinition[];
  controls: Control[] | null;
  results: RunResults;
  persist: () => Promise<void>;
}
