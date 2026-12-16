import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return undefined;
          if (/\/node_modules\/(react|react-dom|scheduler|react-router-dom|@remix-run)\//.test(id)) return 'react-vendor';
          if (/\/node_modules\/(@supabase)\//.test(id)) return 'supabase';
          if (/\/node_modules\/(firebase|@firebase)\//.test(id)) return 'firebase';
          if (id.includes('/node_modules/lucide-react/')) return 'icons';
          if (id.includes('/node_modules/qrcode/')) return 'qrcode';
          return undefined;
        },
      },
    },
  },
});
