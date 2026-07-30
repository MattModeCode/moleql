// `vitest/config` rather than `vite`, because the `test` block below is a vitest
// extension of Vite's own config type.
import { defineConfig } from 'vitest/config';

// Renderer only. The main process and preload are compiled by tsc
// (tsconfig.main.json) because Electron loads them as CommonJS.
export default defineConfig({
  root: 'src',
  // Relative asset URLs, because production loads the renderer over file://.
  base: './',
  publicDir: '../assets',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'chrome130',
    sourcemap: true,
  },
  server: {
    port: 5273,
    strictPort: true,
  },
  test: {
    root: '.',
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/live/**/*.test.ts'],
    environment: 'node',
    coverage: {
      include: ['src/**/*.ts'],
      // Untestable without a real Electron window, a GPU, or a webcam.
      exclude: ['src/**/*.d.ts', 'src/main.ts', 'src/**/*-view.ts', 'src/gesture/pipeline.ts'],
      reporter: ['text', 'json-summary'],
    },
  },
});
