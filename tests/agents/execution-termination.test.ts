import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { temporary } from '../helpers.ts';
import { OPTIONS, invokeFakeCodex } from './execution-helpers.ts';
import { invoke } from '../../src/lib/agents/execution.ts';

const HANG = 'setInterval(()=>{},1000)';

test('invoke timeout terminates process group and removes interrupt listeners', async (t) => {
  // Given
  const root = await temporary(t);
  const initial = process.listenerCount('SIGTERM');

  // When
  const result = await invokeFakeCodex(t, root, HANG, { timeout: 300 });

  // Then
  assert.equal(result.status, 'timeout');
  assert.equal(process.listenerCount('SIGTERM'), initial);
});

test('invoke forwards parent interrupts to process group', async (t) => {
  // Given
  const root = await temporary(t);
  const timer = setTimeout(() => process.emit('SIGTERM'), 300);

  t.onTestFinished(() => clearTimeout(timer));

  // When
  const result = await invokeFakeCodex(t, root, HANG, { timeout: 3000 });

  // Then
  assert.equal(result.signal, 'SIGTERM');
  assert.equal(result.status, 'cancelled');
});

test('invoke escalates timeout termination when the process ignores SIGTERM', async (t) => {
  // Given
  const root = await temporary(t);
  const initial = process.listenerCount('SIGTERM');

  // When
  const result = await invokeFakeCodex(
    t,
    root,
    `process.on('SIGTERM',()=>{});${HANG}`,
    { timeout: 1500 },
  );

  // Then
  assert.equal(result.signal, 'SIGKILL');
  assert.equal(result.status, 'timeout');
  assert.equal(process.listenerCount('SIGTERM'), initial);
});

test('invoke stops the child when the run signal aborts', async (t) => {
  // Given
  const root = await temporary(t);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300);

  t.onTestFinished(() => clearTimeout(timer));

  // When
  const result = await invokeFakeCodex(t, root, HANG, {
    timeout: 3000,
    signal: controller.signal,
  });

  // Then
  assert.equal(result.status, 'cancelled');
  assert.equal(result.signal, 'SIGTERM');
});

test('invoke starts no model call once the run is cancelled', async (t) => {
  // Given
  const root = await temporary(t);
  const controller = new AbortController();

  controller.abort();

  // When
  const result = await invoke(
    { ...OPTIONS, signal: controller.signal },
    root,
    root,
    path.join(root, 'call'),
    'Task',
  );

  // Then
  assert.equal(result.status, 'cancelled');
  await assert.rejects(fs.access(path.join(root, 'call')));
});
