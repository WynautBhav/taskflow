import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// API paths the service worker may keep for offline reading. Everything else under /api, and all of /api/auth, goes to the network only.
const isBoardRead = ({ url }) => url.pathname === '/api/boards' || url.pathname.startsWith('/api/boards/');
const isAuth = ({ url }) => url.pathname.startsWith('/api/auth');

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // lib/pwa.js registers the worker so main.jsx stays small
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'TaskFlow',
        short_name: 'TaskFlow',
        description: 'Boards, tasks and deadlines your whole team sees move live.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f5f3ef',
        theme_color: '#f5f3ef',
        categories: ['productivity'],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        cleanupOutdatedCaches: true,
        // Deep links open the app shell offline, but API and socket paths must never be answered with index.html.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//],
        runtimeCaching: [
          // First match wins: sign-in, 2FA, reset and session calls are never cached, whatever else changes.
          { urlPattern: isAuth, handler: 'NetworkOnly' },
          {
            urlPattern: isBoardRead,
            method: 'GET',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'tf-api',
              networkTimeoutSeconds: 4,
              expiration: { maxAgeSeconds: 5 * 60, maxEntries: 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://api.fontshare.com' || url.origin === 'https://cdn.fontshare.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'tf-fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5180,
    proxy: {
      '/api': 'http://localhost:5050',
      '/socket.io': { target: 'http://localhost:5050', ws: true },
    },
  },
});
