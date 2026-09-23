import { defineConfig } from 'vite';

export default defineConfig({
  envDir: '../',
  server: {
    port: 5173,
    host: 'localhost',
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
      },
      '/matchmake': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
      },
      // Matches Colyseus room WebSocket connections without intercepting Vite dependencies or scripts
      '^/[a-zA-Z0-9_-]+': {
        target: 'ws://localhost:3001',
        ws: true,
        changeOrigin: true,
        bypass(req) {
          // Only proxy if it is an actual WebSocket upgrade request
          if (req.headers.upgrade !== 'websocket') {
            return req.url;
          }
          // Always let Vite handle its own internal modules, assets, and source files
          if (
            req.url.startsWith('/node_modules') ||
            req.url.startsWith('/@') ||
            req.url.startsWith('/src') ||
            req.url.startsWith('/assets') ||
            req.url.startsWith('/themes') ||
            req.url.startsWith('/audio') ||
            req.url.startsWith('/cards') ||
            req.url.startsWith('/favicon') ||
            req.url.endsWith('.html') ||
            req.url.endsWith('.js') ||
            req.url.endsWith('.css')
          ) {
            return req.url;
          }
        },
      },
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
