import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';

config();

const TESTS = ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx', 'tests/integration/**/*.test.ts', 'src/**/*.test.ts'];
const EXCLUDE = ['tests/e2e/**', 'node_modules/**'];
const DB_TESTS = ['tests/unit/*-db.test.ts', 'tests/unit/{admin-settings,pms-owners,rls-audit,rls}.test.ts'];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    conditions: ['react-server'],
  },
  test: {
    // DOM tests: name them *.dom.test.tsx and start the file with `// @vitest-environment jsdom`.
    environment: 'node',
    server: { deps: { inline: ['server-only'] } },
    testTimeout: 15_000,
    hookTimeout: 30_000,
    pool: 'forks',
    // Database tests share one seeded database and count rows in it, so they run one file at a time.
    projects: [
      { extends: true, test: { name: 'unit', include: TESTS, exclude: [...EXCLUDE, ...DB_TESTS], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'db', include: DB_TESTS, exclude: EXCLUDE, maxWorkers: 1, sequence: { groupOrder: 1 } } },
    ],
  },
});
