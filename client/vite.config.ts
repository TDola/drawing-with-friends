import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// Dev proxy forwards REST + Socket.IO to the Node server so the client uses same-origin URLs.
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/socket.io': { target: 'http://localhost:3000', ws: true },
      '/api': 'http://localhost:3000',
    },
  },
});
