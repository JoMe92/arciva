import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './vitest.setup.ts',
    globals: true,
    // Otherwise stylesheets are empty in tests.
    css: { include: /index\.css|design-system/ },
    testTimeout: 20000,
  },
})
