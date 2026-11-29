/// <reference types="node" />
import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

const git = (cmd: string): string => {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};

export default defineConfig({
  base: './',
  define: {
    __BUILD__: JSON.stringify({ commit: git('git rev-parse --short HEAD'), date: git('git log -1 --format=%cs') }),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
