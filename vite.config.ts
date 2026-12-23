/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { allSharePages, APP_PREVIEW, previewTags } from './src/lib/sharePages';

/** Link previews: tags for the app itself, and a page per shared route. */
function linkPreviews(): Plugin {
  return {
    name: 'link-previews',
    transformIndexHtml: (html) =>
      html.replace('</title>', `</title>\n    ${previewTags(APP_PREVIEW)}`),
    generateBundle() {
      for (const page of allSharePages()) this.emitFile({ type: 'asset', ...page });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), linkPreviews()],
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
