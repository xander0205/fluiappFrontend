import { defineConfig, devices } from '@playwright/test';

/** Usa siempre un entorno desechable (puerto 4320): las pruebas crean usuarios ficticios. Ver docs/TESTING.md. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  retries: 0,
  forbidOnly: true,
  reporter: 'list',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  use: { ...devices['Desktop Chrome'], channel: process.env['FLUIA_NAVEGADOR'] ?? 'msedge', baseURL: process.env['FLUIA_E2E_URL'] ?? 'http://localhost:4320', locale: 'es-CO', timezoneId: 'America/Bogota', viewport: { width: 1280, height: 900 }, screenshot: 'only-on-failure', trace: 'off' },
});
