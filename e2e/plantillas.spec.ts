import { readFileSync } from 'node:fs';
import { day, expect, test } from './base';

test('descarga la plantilla con ejemplos, la importa y no la repite', async ({ user, page }) => {
  await user.open('Importar');
  await expect(page.getByRole('link', { name: /^Descargar plantilla de/ })).toHaveCount(8);
  await page.screenshot({ path: 'test-results/plantillas.png', fullPage: true });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Todas las plantillas con ejemplos' }).click()]);
  expect(file.suggestedFilename()).toBe('plantilla-completa-ejemplo.xlsx');
  const path = await file.path();
  const upload = () => page.getByLabel('Archivo', { exact: true }).setInputFiles({ name: 'plantilla.xlsx', mimeType: 'application/octet-stream', buffer: readFileSync(path) });
  await upload();
  await expect(page.getByText('16 de 16 filas para importar')).toBeVisible();
  await expect(page.getByText('Este archivo trae datos de ejemplo')).toBeVisible();
  await page.screenshot({ path: 'test-results/plantillas-revision.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/plantillas-celular.png' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Importar 16 filas' }).click();
  await expect(page.getByRole('heading', { name: 'Importación terminada' })).toBeVisible();
  await user.open('Créditos');
  await expect(page.getByText('Crédito de vivienda (ejemplo)').first()).toBeVisible();
  await user.open('Importar');
  await upload();
  await expect(page.getByText('0 de 15 filas para importar')).toBeVisible();
});

test('una fila con error se explica y las demás se importan', async ({ user, page }) => {
  await user.open('Importar');
  await page.getByLabel('Archivo', { exact: true }).setInputFiles({ name: 'cuentas.csv', mimeType: 'text/csv', buffer: Buffer.from(`Nombre de la cuenta;Tipo;Saldo;Fecha del saldo\nBanco Demo;Cuenta bancaria;1.000.000;${day(-3)}\nCofre;Baúl;5;\n`) });
  await expect(page.getByText('«Tipo» debe ser:')).toBeVisible();
  await page.getByRole('button', { name: 'Importar 1 fila' }).click();
  await expect(page.getByRole('heading', { name: 'Importación terminada' })).toBeVisible();
  await user.open('Cuentas');
  await expect(page.getByText('Banco Demo').first()).toBeVisible();
});
