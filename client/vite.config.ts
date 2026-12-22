import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 7631,
    strictPort: true,
    // 127.0.0.1, not localhost: the server binds IPv4 loopback, and localhost
    // can resolve to ::1 first.
    proxy: { '/api': 'http://127.0.0.1:7630' },
    // order.ts is shared with the server.
    fs: { allow: ['..'] },
  },
});
