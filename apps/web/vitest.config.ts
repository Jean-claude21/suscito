import { defineConfig } from 'vitest/config';

// Apart from `pnpm test`: these need the built screens and Chrome.
export default defineConfig({
  test: {
    include: ['e2e/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    maxWorkers: 3,
    // Several browsers at once: a screen may take more than the usual second to follow.
    expect: { poll: { timeout: 10_000 } },
  },
});
