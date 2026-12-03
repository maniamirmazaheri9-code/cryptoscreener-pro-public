import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['node_modules', '.next'],
    restoreMocks: true,
    env: {
      MARKET_CACHE_TTL_SECONDS: '60',
      MARKET_CACHE_MAX_STALE_SECONDS: '900',
      DATABASE_URL: 'file:./test.db',
    },
  },
});
