import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * The page for visitors of a gallery. It has no service worker and no manifest.
 * With `--mode home` it goes beside the application, for the galleries on the own server.
 * It is built after the application, so that nobody stores it for use without a network.
 */
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: mode === 'home' ? 'dist' : 'dist-gallery',
    emptyOutDir: mode !== 'home',
    // The rules of the page allow no pictures in the code.
    assetsInlineLimit: 0,
    rollupOptions: { input: 'gallery.html' },
  },
}))
