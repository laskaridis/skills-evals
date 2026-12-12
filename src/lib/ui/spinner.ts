/**
 * Shows a spinner with the elapsed time while long-running work is in progress.
 *
 * @module
 */

import { dim, formatDuration, paint } from './terminal.ts';

/**
 * Runs `work` and returns its result or rethrows its error.
 *
 * On a TTY the label animates in place with the elapsed time. Elsewhere nothing is printed, so logs
 * and CI output only contain the lines printed afterwards.
 */
export async function busy<T>(
  label: string,
  work: () => Promise<T>,
): Promise<T> {
  if (!process.stdout.isTTY) {
    return work();
  }

  let frame = 0;
  const started = Date.now();
  const draw = () =>
    process.stdout.write(
      `\r\x1b[2K${paint('cyan', FRAMES[frame++ % FRAMES.length])} ${label} ${dim(formatDuration(Date.now() - started))}`,
    );
  const timer = setInterval(draw, 100);

  timer.unref();
  // The spinner sits at column 0 under the same blank separator that `heading` prints.
  process.stdout.write('\n');
  draw();

  try {
    return await work();
  } finally {
    clearInterval(timer);
    // Moving back onto the separator stops the next heading from adding a second blank line.
    process.stdout.write('\r\x1b[2K\x1b[1A');
  }
}

const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
