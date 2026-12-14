/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: '0.0.0.0',
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
    // Node 25+ ships its own localStorage global, which is undefined without
    // --localstorage-file and hides jsdom's (still true in vitest 4). Turn it
    // off so tests use jsdom's.
    execArgv: ['--no-experimental-webstorage'],
  },
});
