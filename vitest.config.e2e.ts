import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    // The test files share one database, so they run one at a time.
    fileParallelism: false,
    // Test-only values, so the tests do not depend on your .env file.
    env: {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/time_keeper_test',
      ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
      REFRESH_TOKEN_SECRET: 'test-only-refresh-secret-0123456789abcdef',
      ACCESS_TOKEN_LIFETIME: '15m',
      REFRESH_TOKEN_LIFETIME: '14d',
    },
    include: ['**/*.e2e-spec.ts'],
  },
});
