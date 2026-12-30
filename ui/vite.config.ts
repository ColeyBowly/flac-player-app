import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
export default defineConfig({ base: './', plugins: [preact()], build: { target: 'chrome120', chunkSizeWarningLimit: 3000, assetsInlineLimit: 0 } });
