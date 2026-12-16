import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['src/core/rules/**/*.ts'],
      exclude: ['src/core/rules/**/*.test.ts', 'src/core/rules/index.ts', 'src/core/rules/types.ts'],
      reporter: ['text', 'json-summary'],
    },
  },
});
