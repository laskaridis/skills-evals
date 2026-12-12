import { test } from 'vitest';
import * as fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import { put, temporary } from '../helpers.ts';
import { listFixtureFiles } from '../../src/lib/cases/fixtures.ts';

const installedSkill = '.agents/skills/skill';

test('fixture files are listed recursively without packaging markers', async (t) => {
  // Given
  const fixtures = await temporary(t);

  await put(fixtures, '.gitkeep');
  await put(fixtures, 'docs/.gitkeep');
  await put(fixtures, 'docs/guide.md', 'Guide');
  await put(fixtures, 'notes.md', 'Notes');

  // When
  const files = await listFixtureFiles(fixtures, installedSkill);

  // Then
  assert.deepEqual(files, ['docs/guide.md', 'notes.md']);
});

for (const [name, arrange, pattern] of [
  [
    'git directory',
    (fixtures) => fs.mkdir(path.join(fixtures, '.git')),
    /Unsafe fixture/,
  ],
  ['newline path', (fixtures) => put(fixtures, 'bad\nname'), /Unsafe fixture/],
  [
    'carriage return path',
    (fixtures) => put(fixtures, 'bad\rname'),
    /Unsafe fixture/,
  ],
  [
    'backslash path',
    (fixtures) => put(fixtures, 'bad\\name'),
    /Unsafe fixture/,
  ],
  [
    'skill collision',
    (fixtures) =>
      fs.mkdir(path.join(fixtures, installedSkill), { recursive: true }),
    /collision/,
  ],
  [
    'skill ancestor collision',
    (fixtures) => put(fixtures, '.agents'),
    /collision/,
  ],
  [
    'symlink',
    (fixtures) => fs.symlink('/outside', path.join(fixtures, 'link')),
    /Non-regular/,
  ],
] as [string, (fixtures: string) => Promise<unknown>, RegExp][]) {
  test(`fixtures reject ${name}`, async (t) => {
    // Given
    const fixtures = await temporary(t);

    await arrange(fixtures);

    // When
    const act = () => listFixtureFiles(fixtures, installedSkill);

    // Then
    await assert.rejects(act, pattern);
  });
}
