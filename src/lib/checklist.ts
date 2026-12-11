/**
 * Parses a case's expected.md checklist into requirements.
 *
 * @module
 */

import type { Requirement } from './cases.ts';
import { nonempty } from './utils.ts';

/**
 * Parses `- [id] text` items, each optionally followed by indented
 * continuation lines. Blank lines are ignored.
 * @param markdown The checklist text; LF or CRLF line endings.
 * @param source Where the text came from; cited in errors with the line number.
 * @returns The requirements in document order, with unique IDs.
 * @throws On a duplicate or empty requirement, an orphan continuation or any
 * other line.
 */
export function parseChecklist(
  markdown: string,
  source: string,
): Requirement[] {
  const requirements: Requirement[] = [];
  const seen = new Set();

  const fail = (line: number, message: string): never => {
    throw new Error(`${source}:${line}: ${message}`);
  };

  let current: Requirement | undefined;

  for (const [index, line] of markdown.split(/\r?\n/).entries()) {
    if (!line.trim()) {
      continue;
    }

    const match = line.match(
      /^- \[([a-zA-Z0-9][a-zA-Z0-9_-]*)\](?:[ \t]+(.*))?$/,
    );

    if (match) {
      const [, id, text = ''] = match;

      if (seen.has(id)) {
        fail(index + 1, `Duplicate requirement ID: ${id}`);
      }

      if (!nonempty(text)) {
        fail(index + 1, `Empty requirement: ${id}`);
      }

      seen.add(id);
      current = { id, text: text.trim() };
      requirements.push(current);
    } else if (/^(?: {2,}|\t)\S/.test(line) || /^(?: {2,}|\t).+/.test(line)) {
      if (!current) {
        fail(index + 1, 'Continuation without a requirement');
      }

      current!.text += '\n' + line.trim();
    } else {
      fail(index + 1, 'Expected - [id] text or an indented continuation');
    }
  }

  return requirements;
}
