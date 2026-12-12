/**
 * Normalized agent trace and the JSONL splitting its parsers share.
 *
 * @module
 */

import type { JsonRecord } from '../utils.ts';

/** What one agent CLI call reported, normalized across agents. */
export interface Trace {
  session_id: string | null;
  completed: boolean;
  usage: unknown[];
  usage_note: string;
  errors: JsonRecord[];
  failed: boolean;
  messages: string[];
  parse_errors: string[];
  /** Final answer when the CLI reports it in the trace itself. */
  final?: string | null;
  /** Settings the CLI reports in the trace itself. */
  init?: JsonRecord | null;
}

/**
 * Parses a JSONL trace, one event per non-blank line.
 *
 * @returns The parsed events and the raw lines that were not valid JSON.
 */
export function parseJsonLines(raw: string): {
  events: JsonRecord[];
  parseErrors: string[];
} {
  const events: JsonRecord[] = [];
  const parseErrors: string[] = [];

  for (const line of raw.split('\n').filter((line) => line.trim())) {
    try {
      events.push(JSON.parse(line));
    } catch {
      parseErrors.push(line);
    }
  }

  return { events, parseErrors };
}
