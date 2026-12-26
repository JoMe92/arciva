import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** The page for visitors of the gallery host. It has no service worker and no manifest. */
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: 'dist-gallery',
    // The rules of the page allow no pictures in the code.
    assetsInlineLimit: 0,
    rollupOptions: { input: 'gallery.html' },
  },
})
