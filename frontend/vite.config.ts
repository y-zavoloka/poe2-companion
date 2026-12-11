import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': process.env.POE2_API_URL || 'http://127.0.0.1:8000',
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./src/test-setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/api/generated.ts', 'src/**/*.test.{ts,tsx}', 'src/test-setup.ts'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: { lines: 65, branches: 60 },
    },
  },
})
