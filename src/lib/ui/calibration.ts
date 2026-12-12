/**
 * Prints how well the judge agreed with the expected verdicts of the calibration controls.
 *
 * @module
 */

import type { CalibrationResult } from '../judge/calibration.ts';
import { dim, firstLine, heading, icons, line } from './terminal.ts';

/** Prints the calibration heading, then one line per control, or a single line when calibration did not run. */
export function printCalibration(calibration: CalibrationResult) {
  heading('calibration');

  if (calibration.status === 'unavailable') {
    console.log(
      line(icons.skip(), dim('unavailable'), dim(calibration.reason ?? '')),
    );
    return;
  }

  if (calibration.status === 'harness_error') {
    console.log(
      line(
        icons.fail(),
        'harness error',
        firstLine(calibration.reason ?? 'unknown error'),
      ),
    );
    return;
  }

  for (const control of calibration.controls ?? []) {
    const expected = Object.entries(control.expected);
    const mismatched = expected.filter(
      ([id, state]) =>
        control.judge.verdicts.find((f) => f.id === id)?.status !== state,
    ).length;

    if (control.status === 'pass') {
      console.log(
        line(
          icons.ok(),
          control.id,
          `judge agreed with all ${expected.length} expected verdicts`,
        ),
      );
    } else if (control.status === 'judge_error') {
      console.log(
        line(icons.fail(), control.id, `judge ${control.judge.status}`),
      );
    } else {
      console.log(
        line(
          icons.fail(),
          control.id,
          `judge disagreed on ${mismatched}/${expected.length} expected verdicts`,
        ),
      );
    }
  }
}
