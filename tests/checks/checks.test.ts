import { test } from 'vitest';
import assert from 'node:assert/strict';
import { put, temporary } from '../helpers.ts';
import { loadDeterministicChecksFor } from '../../src/lib/checks/checks.ts';

test('optional checks module is null when absent and rejected when not a file', async (t) => {
  // Given
  const root = await temporary(t);
  const empty = await temporary(t);

  await put(root, 'checks.ts/inner.ts', '');

  // When
  const hooks = await loadDeterministicChecksFor(empty);
  const act = () => loadDeterministicChecksFor(root);

  // Then
  assert.equal(hooks, null);
  await assert.rejects(act, /Expected ordinary module/);
});

test('hooks must export checkCase when checks.ts exists', async (t) => {
  // Given
  const validHooks = await temporary(t);
  const invalid = await temporary(t);
  const empty = await temporary(t);

  await put(validHooks, 'checks.ts', 'export function checkCase() {}');
  await put(invalid, 'checks.ts', 'export const other = 1;');

  // When
  const loaded = await loadDeterministicChecksFor(validHooks);
  const none = await loadDeterministicChecksFor(empty);
  const act = () => loadDeterministicChecksFor(invalid);

  // Then
  assert.equal(typeof loaded.checkCase, 'function');
  assert.equal(none, null);
  await assert.rejects(act, /checks.ts must export checkCase/);
});

for (const name of ['checks.mts', 'checks.js', 'checks.mjs']) {
  test(`hooks load from ${name}`, async (t) => {
    // Given
    const suite = await temporary(t);

    await put(suite, name, 'export function checkCase() {}');

    // When
    const loaded = await loadDeterministicChecksFor(suite);

    // Then
    assert.equal(typeof loaded.checkCase, 'function');
  });
}

test('a suite with more than one check hook is rejected', async (t) => {
  // Given
  const suite = await temporary(t);

  await put(suite, 'checks.ts', 'export function checkCase() {}');
  await put(suite, 'checks.mjs', 'export function checkCase() {}');

  // When
  const act = () => loadDeterministicChecksFor(suite);

  // Then
  await assert.rejects(
    act,
    /more than one check hook: checks\.ts, checks\.mjs/,
  );
});

test('a JavaScript hook names its own file when checkCase is missing', async (t) => {
  // Given
  const suite = await temporary(t);

  await put(suite, 'checks.js', 'export const other = 1;');

  // When
  const act = () => loadDeterministicChecksFor(suite);

  // Then
  await assert.rejects(act, /checks\.js must export checkCase/);
});
