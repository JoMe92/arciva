import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const manifest = JSON.parse(
  readFileSync(new URL('./public/manifest.webmanifest', import.meta.url), 'utf-8')
)

const resolveKeyPath = (value?: string) => {
  if (!value) return undefined
  return path.isAbsolute(value) ? value : path.resolve(process.cwd(), value)
}

/**
 * `main.tsx` loads the application only after the language. Without this, the browser would
 * learn of its files one round trip later.
 */
const preloadStart = (): Plugin => ({
  name: 'arciva-preload-start',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const chunks = Object.values(bundle ?? {}).filter((file) => file.type === 'chunk')
      const start = chunks.find((chunk) =>
        chunk.moduleIds.some((id) => id.endsWith('/src/start.tsx'))
      )
      const main = chunks.find((chunk) => chunk.isEntry)
      if (!start || !main) return []
      const known = [main.fileName, ...main.imports]
      return [start.fileName, ...start.imports]
        .filter((file) => !known.includes(file))
        .map((file) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: true, href: `/${file}` },
          injectTo: 'head',
        }))
    },
  },
})

/** The server of Arciva answers the link of a gallery with the page for visitors. */
const visitorPage = (): Plugin => ({
  name: 'arciva-visitor-page',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      if (request.url?.startsWith('/g/')) request.url = '/gallery.html'
      next()
    })
  },
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const enableHttps = env.DEV_SERVER_HTTPS === 'true' || env.DEV_SERVER_HTTPS === '1'
  const httpsKeyPath = resolveKeyPath(env.DEV_SERVER_HTTPS_KEY)
  const httpsCertPath = resolveKeyPath(env.DEV_SERVER_HTTPS_CERT)
  const https =
    enableHttps && httpsKeyPath && httpsCertPath
      ? {
          key: readFileSync(httpsKeyPath),
          cert: readFileSync(httpsCertPath),
        }
      : enableHttps
        ? true
        : undefined

  const enableDevSw =
    mode === 'development' && (env.ENABLE_PWA_DEV === 'true' || env.VITE_ENABLE_PWA_DEV === 'true')

  const plugins = [
    react(),
    preloadStart(),
    visitorPage(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
      manifest,
      workbox: {
        navigateFallback: 'index.html',
        // Visitors have a page of their own, also in the browser of the owner.
        navigateFallbackDenylist: [/^\/v1\//, /^\/g\//],
        importScripts: ['share-target.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
        runtimeCaching: [
          {
            // Downloads are no pages, and may be larger than the memory.
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' && !/^\/(v1|g)\//.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'arciva-pages',
              networkTimeoutSeconds: 5,
            },
          },
          {
            urlPattern: ({ request }) =>
              request.destination === 'style' || request.destination === 'script',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'arciva-assets',
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/icons/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'arciva-icons',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: enableDevSw,
        suppressWarnings: true,
        navigateFallback: 'index.html',
      },
    }),
  ]

  return {
    plugins,
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      https,
      proxy: {
        '/v1': 'http://localhost:8000',
      },
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      strictPort: true,
      https,
    },
  }
})
