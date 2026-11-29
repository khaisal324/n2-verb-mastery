import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (id.includes('/src/data/pack4/')) {
            return 'data-pack4';
          }
          if (id.includes('/src/data/pack3/')) {
            return 'data-pack3';
          }
          if (id.includes('/src/data/pack2/')) {
            return 'data-pack2';
          }
          if (id.includes('/src/data/verbs')) {
            return 'data-pack1';
          }
          return undefined;
        },
      },
    },
  },
});
