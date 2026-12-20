import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps asset paths relative, so the site works on GitHub Pages
// whatever the repository's name or letter case.
export default defineConfig({
  base: './',
  plugins: [react()],
});
