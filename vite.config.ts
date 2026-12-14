import {defineConfig} from 'vite';

// The app is served from the site root on Firebase Hosting. program.js and config.js stay at the repo root:
// the MCP server's deploy copies them into functions/.
export default defineConfig({
  build: {outDir: 'dist', emptyOutDir: true},
});
