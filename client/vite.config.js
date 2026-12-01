import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      // forwards /api calls to the express server so we don't need CORS or hardcoded urls
      proxy: {
        '/api': env.VITE_API_PROXY || 'http://localhost:5000',
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/setupTests.js',
      // Node 25+ has its own localStorage that hides the one from jsdom, so turn Node's off
      // (older Node versions don't know the flag, so only pass it where it exists)
      execArgv: process.allowedNodeEnvironmentFlags.has('--experimental-webstorage')
        ? ['--no-experimental-webstorage']
        : [],
    },
  }
})
