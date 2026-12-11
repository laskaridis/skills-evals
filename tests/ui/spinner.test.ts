import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { busy } from '../../src/lib/ui/spinner.ts';
import { capture, ESCAPE, setTTY, useTerminal } from './helpers.ts';

const ERASE_LINE_AND_MOVE_UP = `\r${ESCAPE}[2K${ESCAPE}[1A`;

useTerminal();

test('busy returns the value of the work and prints nothing off a TTY', async () => {
  // Given
  const lines = capture();
  const write = vi.spyOn(process.stdout, 'write');

  // When
  const value = await busy('executing', async () => 42);

  // Then
  assert.equal(value, 42);
  assert.deepEqual(lines, []);
  assert.equal(write.mock.calls.length, 0);
});

test('busy rethrows errors from the work and prints nothing off a TTY', async () => {
  // Given
  const lines = capture();

  // When
  const outcome = busy('executing', async () => {
    throw new Error('boom');
  });

  // Then
  await assert.rejects(outcome, /boom/);
  assert.deepEqual(lines, []);
});

test('busy animates on a TTY and clears the line when the work throws', async () => {
  // Given
  setTTY(true);

  const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

  // When
  const outcome = busy('executing', async () => {
    throw new Error('boom');
  });

  // Then
  await assert.rejects(outcome, /boom/);

  const written = write.mock.calls.map((call) => String(call[0]));

  assert.ok(written.some((text) => text.includes('executing')));
  assert.ok(written.some((text) => text.includes('0.0s')));
  assert.equal(written.at(-1), ERASE_LINE_AND_MOVE_UP);
});

test('busy returns the value on a TTY and clears the line', async () => {
  // Given
  setTTY(true);

  const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

  // When
  const value = await busy('judging', async () => 'done');

  // Then
  assert.equal(value, 'done');
  assert.equal(String(write.mock.calls.at(-1)?.[0]), ERASE_LINE_AND_MOVE_UP);
});

test('busy draws the spinner at column 0 under the heading separator and hands back to heading', async () => {
  // Given
  setTTY(true);

  const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

  // When
  await busy('complete', async () => 'done');

  // Then
  const written = write.mock.calls.map((call) => String(call[0]));
  const spinner = written.find((text) => text.includes('complete')) as string;

  assert.equal(written[0], '\n');
  assert.ok(spinner.startsWith(`\r${ESCAPE}[2K`));
  assert.ok(!spinner.slice(`\r${ESCAPE}[2K`.length).startsWith(' '));
  assert.match(spinner, /complete/);
  assert.equal(written.at(-1), ERASE_LINE_AND_MOVE_UP);
});
