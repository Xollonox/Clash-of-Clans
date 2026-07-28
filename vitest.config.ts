import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/simulation/**/*.test.ts', 'tests/content/**/*.test.ts', 'tests/save/**/*.test.ts'],
    exclude: ['tests/browser/**'],
    reporters: ['default'],
    globals: false,
  },
});
