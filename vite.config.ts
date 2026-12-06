/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 3000 },
  test: { include: ['tests/**/*.test.ts'] },
});
