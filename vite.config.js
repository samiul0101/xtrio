import { defineConfig } from 'vite';

// Static site: `npm run build` outputs plain HTML/CSS/JS to ./dist
export default defineConfig({
  build: { outDir: 'dist', emptyOutDir: true },
});
