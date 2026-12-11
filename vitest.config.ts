import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';

config();

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    conditions: ['react-server'],
  },
  test: {
    // DOM tests: name them *.dom.test.tsx and start the file with `// @vitest-environment jsdom`.
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx', 'tests/integration/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    server: { deps: { inline: ['server-only'] } },
    testTimeout: 15_000,
    hookTimeout: 30_000,
    pool: 'forks',
  },
});
