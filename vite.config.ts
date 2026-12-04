import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['vantage-logo-192.png', 'vantage-logo-512.png'],
      manifest: {
        id: '/',
        name: 'Vantage11 — Engineering & Product Community',
        short_name: 'Vantage11',
        description:
          'Track community skills, ship projects with weighted contribution scoring, and brainstorm ideas offline-first.',
        theme_color: '#05060B',
        background_color: '#05060B',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/',
        categories: ['productivity', 'business', 'social'],
        icons: [
          {
            src: '/vantage-logo-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/vantage-logo-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
        shortcuts: [
          {
            name: 'My Profile',
            short_name: 'Profile',
            description: 'Open your Vantage11 builder profile and skills',
            url: '/?tab=profile',
            icons: [{ src: '/vantage-logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Community Chat',
            short_name: 'Chat',
            description: 'Jump into channels and 1:1 direct messages',
            url: '/?tab=chat',
            icons: [{ src: '/vantage-logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Projects & Impact',
            short_name: 'Projects',
            description: 'Track milestones and weighted contributions',
            url: '/?tab=projects',
            icons: [{ src: '/vantage-logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Skill Directory',
            short_name: 'Community',
            description: 'Browse community experts and learning squads',
            url: '/?tab=community',
            icons: [{ src: '/vantage-logo-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
});
