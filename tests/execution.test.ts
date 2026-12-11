import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { temporary, put } from './helpers.ts';
import { fakeCodex } from './fake-clis.ts';
import { OPTIONS, invokeFakeCodex } from './execution-helpers.ts';
import { invoke, TIMEOUT } from '../src/lib/execution.ts';
import { readJSON } from '../src/lib/utils.ts';

for (const [name, script, status] of [
  ['success', 'console.log(JSON.stringify({type:"turn.completed"}));', 'ok'],
  [
    'crash',
    'process.stderr.write("failed");process.exit(2)',
    'execution_error',
  ],
  ['malformed', 'console.log("not JSON")', 'execution_error'],
  [
    'missing completion',
    'console.log(JSON.stringify({type:"thread.started"}))',
    'execution_error',
  ],
  [
    'failed turn',
    'console.log(JSON.stringify({type:"turn.failed"}));console.log(JSON.stringify({type:"turn.completed"}));',
    'execution_error',
  ],
  [
    'event fallback',
    'console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:"Event answer"}}));console.log(JSON.stringify({type:"turn.completed"}));',
    'ok',
  ],
]) {
  test(`invoke classifies ${name} and saves evidence`, async (t) => {
    // Given
    const root = await temporary(t);
    const directory = path.join(root, 'call');

    // When
    const result = await invokeFakeCodex(t, root, script, { timeout: 3000 });
    const prompt = await fs.readFile(
      path.join(directory, 'prompt.txt'),
      'utf8',
    );
    const saved = await readJSON(path.join(directory, 'execution.json'));

    // Then
    assert.equal(result.status, status);
    assert.equal(prompt, 'Request');
    assert.equal(saved.status, status);

    if (name === 'event fallback') {
      assert.equal(result.final_response, 'Event answer');
    }

    if (name === 'crash') {
      assert.equal(
        await fs.readFile(path.join(directory, 'stderr.txt'), 'utf8'),
        'failed',
      );
    }
  });
}

test('invoke retains supplied final file over event text and supplies stdin', async (t) => {
  // Given
  const root = await temporary(t);
  const timers = vi.spyOn(globalThis, 'setTimeout');

  t.onTestFinished(() => timers.mockRestore());
  await put(root, 'call/final.txt', 'Saved');

  // When
  const result = await invokeFakeCodex(
    t,
    root,
    'process.stdin.on("data",x=>process.stderr.write(x));process.stdin.on("end",()=>console.log(JSON.stringify({type:"turn.completed"})))',
    {},
    'Input',
  );
  const stderr = await fs.readFile(path.join(root, 'call/stderr.txt'), 'utf8');
  const command = await fs.access(path.join(root, 'call/command.json')).then(
    () => true,
    () => false,
  );

  // Then
  assert.equal(result.final_response, 'Saved');
  assert.equal(stderr, 'Input');
  assert.ok(timers.mock.calls.some(([, delay]) => delay === TIMEOUT));
  assert.equal(command, false);
});

test('invoke reports failed spawn', async (t) => {
  // Given
  const root = await temporary(t);
  const oldPath = process.env.PATH;

  t.onTestFinished(() => {
    process.env.PATH = oldPath;
  });
  process.env.PATH = path.join(root, 'empty');

  // When
  const result = await invoke(
    OPTIONS,
    root,
    root,
    path.join(root, 'call'),
    'Task',
  );

  // Then
  assert.equal(result.status, 'execution_error');
  assert.match(result.spawn_error!, /ENOENT/);
});

for (const mode of [
  'full',
  'empty',
  'none',
  'missing',
  'unmatched',
  'malformed',
]) {
  test(`invoke captures requested settings and ${mode} observed context`, async (t) => {
    // Given
    const root = await temporary(t);
    const bin = await fakeCodex(root);
    const oldPath = process.env.PATH;
    const oldMode = process.env.FAKE_CONTEXT;
    const record = path.join(root, 'args.json');

    t.onTestFinished(() => {
      process.env.PATH = oldPath;
      delete process.env.FAKE_CODEX_ARGS;

      if (oldMode === undefined) {
        delete process.env.FAKE_CONTEXT;
      } else {
        process.env.FAKE_CONTEXT = oldMode;
      }
    });
    process.env.PATH = `${bin}:${oldPath}`;
    process.env.FAKE_CONTEXT = mode;
    process.env.FAKE_CODEX_ARGS = record;

    // When
    const result = await invoke(
      OPTIONS,
      root,
      root,
      path.join(root, 'call'),
      'Task',
      mode === 'full' ? { judge: true, schema: 'schema.json' } : {},
    );
    const args: string[] = await readJSON(record);
    const command = await fs.access(path.join(root, 'call/command.json')).then(
      () => true,
      () => false,
    );

    // Then
    assert.equal(result.status, 'ok');
    assert.equal(command, false);
    assert.equal(result.final_response, 'Saved response');

    if (mode === 'full') {
      assert.deepEqual(result.observed_settings, {
        model: 'observed',
        reasoning: 'high',
        sandbox: 'workspace-write',
        approval_policy: 'never',
      });
    } else if (mode === 'empty') {
      assert.deepEqual(result.observed_settings, {
        model: null,
        reasoning: null,
        sandbox: null,
        approval_policy: null,
      });
    } else {
      assert.equal(result.observed_settings, null);
    }

    assert.ok(args.includes(mode === 'full' ? 'judge' : 'agent'));
    assert.ok(args.includes('--ignore-user-config'));

    if (mode === 'full') {
      assert.equal(args[0], 'exec');
      assert.ok(!args.includes('resume'));
      assert.ok(args.includes('--output-schema'));
    }
  });
}
