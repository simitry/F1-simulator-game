import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    fs: {
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        fileURLToPath(new URL('../data/circuits/', import.meta.url)),
        fileURLToPath(new URL('../reports/local/monza-openf1/', import.meta.url)),
        fileURLToPath(new URL('../reports/local/qualifying-2024/', import.meta.url)),
      ],
    },
  },
});
