import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // index.ts only reads the environment and starts the listener and the poller.
      exclude: ['src/**/*.spec.ts', 'src/index.ts'],
      reporter: ['text', 'lcov', 'json-summary'],
      thresholds: { statements: 88, branches: 80, functions: 78, lines: 88 },
    },
  },
});
