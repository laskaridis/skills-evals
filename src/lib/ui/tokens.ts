/**
 * Totals and formats the tokens reported by agent and judge executions.
 *
 * @module
 */

import type { Execution } from '../agents/execution.ts';

/**
 * Sums input and output tokens over `executions` into a line such as `agent 1.5k in / 300 out`.
 * Returns null when no execution reported usage.
 */
export function tokenSummary(
  label: string,
  executions: (Execution | undefined)[],
) {
  const counted = executions.map(_tokensOf).filter((t) => t !== null);

  if (!counted.length) {
    return null;
  }

  const input = counted.reduce((sum, t) => sum + t.input, 0);
  const output = counted.reduce((sum, t) => sum + t.output, 0);

  return `${label} ${_formatTokens(input)} in / ${_formatTokens(output)} out`;
}

// Raw CLI usage: Claude reports cache tokens separately from input_tokens, and
// resumed Codex sessions report cumulative totals, so take the last turn per
// execution instead of summing turns.
function _tokensOf(execution: Execution | undefined) {
  const usages = Array.isArray(execution?.usage) ? execution.usage : [];
  const last = usages.filter((u) => u && typeof u === 'object').at(-1);

  if (!last) {
    return null;
  }

  const count = (key: string) =>
    typeof last[key] === 'number' ? (last[key] as number) : 0;

  return {
    input:
      count('input_tokens') +
      count('cache_creation_input_tokens') +
      count('cache_read_input_tokens'),
    output: count('output_tokens'),
  };
}

function _formatTokens(count: number) {
  if (count < 1000) {
    return String(count);
  }

  return count < 1_000_000
    ? `${(count / 1000).toFixed(1)}k`
    : `${(count / 1_000_000).toFixed(2)}M`;
}
