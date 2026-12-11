import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { temporary, put } from './helpers.ts';
import { loadCases } from '../src/lib/cases.ts';

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
}));

async function suite(t: import('vitest').TestContext) {
  const root = await temporary(t);

  for (const id of ['z-last', 'a-first']) {
    await put(root, `cases/${id}/fixtures/.gitkeep`);
    await put(root, `cases/${id}/prompt.md`, 'Task');
    await put(root, `cases/${id}/expected.md`, '- [works] Works');
  }

  return root;
}

test('case loading parses the checklist and cites expected.md in its errors', async (t) => {
  // Given
  const root = await suite(t);
  const valid = await suite(t);

  await put(root, 'cases/a-first/expected.md', '- [id] A\n- [id] B');

  // When
  const [first] = await loadCases(valid, 'skill');
  const result = loadCases(root, 'skill');

  // Then
  assert.deepEqual(first.requirements, [{ id: 'works', text: 'Works' }]);
  await assert.rejects(result, /a-first[\\/]expected\.md:2:/);
});

test('case discovery sorts, omits packaging markers, and handles empty inputs', async (t) => {
  // Given
  const root = await suite(t);
  const initial = await loadCases(root, 'skill');

  await fs.unlink(path.join(root, 'cases/a-first/fixtures/.gitkeep'));

  // When
  const cases = await loadCases(root, 'skill');

  await put(root, 'cases/a-first/fixtures/new.md', 'Changed');
  const changed = await loadCases(root, 'skill');

  // Then
  assert.deepEqual(
    initial.map((c) => c.id),
    ['a-first', 'z-last'],
  );
  assert.deepEqual(initial[0].fixtureFiles, []);
  assert.notEqual(changed[0].inputHash, cases[0].inputHash);
});

for (const [name, mutate, pattern] of [
  ['unsafe skill', async () => {}, /Unsafe skill/],
  [
    'missing root',
    (root) => fs.rm(path.join(root, 'cases'), { recursive: true }),
    /Missing directory/,
  ],
  [
    'nonregular root',
    async (root) => {
      await fs.rm(path.join(root, 'cases'), { recursive: true });
      await put(root, 'cases');
    },
    /ordinary directory/,
  ],
  [
    'no cases',
    (root) =>
      fs
        .rm(path.join(root, 'cases'), { recursive: true })
        .then(() => fs.mkdir(path.join(root, 'cases'))),
    /No cases/,
  ],
  [
    'unsafe directory',
    (root) => fs.mkdir(path.join(root, 'cases/bad.name')),
    /safe case/,
  ],
  ['file instead of case', (root) => put(root, 'cases/file'), /safe case/],
  [
    'missing prompt',
    (root) => fs.unlink(path.join(root, 'cases/a-first/prompt.md')),
    /requires/,
  ],
  [
    'missing expected',
    (root) => fs.unlink(path.join(root, 'cases/a-first/expected.md')),
    /requires/,
  ],
  [
    'empty expected',
    (root) => put(root, 'cases/a-first/expected.md', ' '),
    /Empty file/,
  ],
  [
    'directory prompt',
    async (root) => {
      await fs.unlink(path.join(root, 'cases/a-first/prompt.md'));
      await fs.mkdir(path.join(root, 'cases/a-first/prompt.md'));
    },
    /ordinary file/,
  ],
  [
    'missing fixtures',
    (root) =>
      fs.rm(path.join(root, 'cases/a-first/fixtures'), { recursive: true }),
    /Missing directory/,
  ],
  [
    'skill collision',
    (root) =>
      fs.mkdir(path.join(root, 'cases/a-first/fixtures/.agents/skills/skill'), {
        recursive: true,
      }),
    /collision/,
  ],
] as [string, (root: string) => Promise<unknown>, RegExp][]) {
  test(`case preflight rejects ${name}`, async (t) => {
    // Given
    const root = await suite(t);
    const skill = name === 'unsafe skill' ? '../unsafe' : 'skill';

    await mutate(root);

    // When
    const result = loadCases(root, skill);

    // Then
    await assert.rejects(result, pattern);
  });
}

test('case loading propagates filesystem errors other than missing optional files', async (t) => {
  // Given
  const root = await suite(t);
  const lstat = fs.lstat;
  const fault = Object.assign(new Error('disk failed'), { code: 'EIO' });
  const spy = vi.spyOn(fs, 'lstat').mockImplementation((file, ...args) => {
    if (String(file).endsWith('prompt.md')) {
      return Promise.reject(fault);
    }

    return lstat(file, ...args);
  });

  t.onTestFinished(() => spy.mockRestore());

  // When
  const result = loadCases(root, 'skill');

  // Then
  await assert.rejects(result, /disk failed/);
});

test('case order does not depend on filesystem enumeration order', async (t) => {
  // Given
  const root = await suite(t);
  const readdir = fs.readdir;
  const spy = vi
    .spyOn(fs, 'readdir')
    .mockImplementation(async (file, ...args) => {
      const entries = await readdir(file, ...args);
      return String(file) === path.join(root, 'cases')
        ? entries.reverse()
        : entries;
    });

  t.onTestFinished(() => spy.mockRestore());

  // When
  const cases = await loadCases(root, 'skill');

  // Then
  assert.deepEqual(
    cases.map((c) => c.id),
    ['a-first', 'z-last'],
  );
});
