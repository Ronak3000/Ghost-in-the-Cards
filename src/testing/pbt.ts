import fc from 'fast-check';

/** Fixed seed so property-test runs are reproducible. */
export const PBT_SEED = 20260101;

/** Minimum number of runs for every property test. */
export const PBT_NUM_RUNS = 100;

/**
 * Shared fast-check parameters. Use as `fc.assert(property, pbtParams())`.
 * numRuns can be raised but never lowered below PBT_NUM_RUNS.
 */
export function pbtParams<T = unknown>(
  overrides: fc.Parameters<T> = {},
): fc.Parameters<T> {
  return {
    ...overrides,
    seed: PBT_SEED,
    numRuns: Math.max(PBT_NUM_RUNS, overrides.numRuns ?? PBT_NUM_RUNS),
  };
}
