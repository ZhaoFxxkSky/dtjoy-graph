import { defineConfig } from '@playwright/test'

const port = Number(process.env.DTJOY_TEST_PORT ?? 5217)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid test port')
const baseURL = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    baseURL,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js -c demo/vite.config.ts --host 127.0.0.1 --port ' + port,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
