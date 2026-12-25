import { defineConfig } from 'vitest/config';

// Apart from `pnpm test`: these need the built screens and Chrome.
export default defineConfig({
  test: { include: ['e2e/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, maxWorkers: 3 },
});
