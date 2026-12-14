import {defineConfig} from 'vitest/config';

// The app is served from the site root on Firebase Hosting. program.js and config.js stay at the repo root:
// the MCP server's deploy copies them into functions/.
export default defineConfig({
  build: {outDir: 'dist', emptyOutDir: true},
  // functions/ has its own tests (node:test); Vitest runs only the app's.
  test: {include: ['src/**/*.test.ts'], environment: 'node'},
});
