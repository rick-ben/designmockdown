/**
 * Vite config for the canvas app.
 *
 * The app is a separate root from the Node library on purpose: the library keeps running straight
 * from TypeScript with no build step, while the browser UI needs JSX and bare-module resolution.
 * Only this directory is bundled; `dist/app` is what the server reads at runtime.
 */

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  root: here,
  base: '/',
  plugins: [react()],
  build: {
    outDir: resolve(here, '../dist/app'),
    emptyOutDir: true,
  },
  server: {
    port: 5174,
    // The workbench server owns the document; the dev server only serves the UI
    proxy: {
      '/api': 'http://localhost:5879',
      '/vendor': 'http://localhost:5879',
    },
  },
})