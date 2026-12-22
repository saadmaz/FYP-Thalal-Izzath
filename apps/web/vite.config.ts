import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Same-origin in dev: the browser calls /v1/* and Vite forwards to the API.
    proxy: { '/v1': 'http://localhost:4000' },
  },
});
