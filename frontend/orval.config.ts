import { defineConfig } from 'orval'

export default defineConfig({
  companion: {
    input: '../backend/openapi.json',
    output: {
      target: './src/api/generated.ts',
      mode: 'single',
      client: 'fetch',
      override: {
        mutator: { path: './src/api/http.ts', name: 'apiFetch' },
        fetch: { includeHttpResponseReturnType: false },
      },
    },
  },
})
