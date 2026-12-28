import { expect, test } from './base';

test('entidades: busca, completa los datos, los usa en una cuenta y los restablece', async ({ user, page }) => {
  const saved = () => expect(page.getByRole('dialog')).toHaveCount(0);
  await user.open('Entidades');
  await expect(page.getByRole('status').filter({ hasText: '68 entidades' })).toBeVisible();
  await page.getByLabel('Buscar').fill('bogota');
  await page.getByRole('button', { name: 'Editar Banco de Bogotá' }).click();
  await page.getByLabel('Nombre').fill('Banco de siempre');
  await page.getByLabel('Teléfono').fill('601 000 0000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await saved();
  await page.getByLabel('Buscar').fill('860.002.964');
  await expect(page.getByRole('row', { name: /Banco de siempre.*Editada.*601 000 0000/ })).toBeVisible();

  await page.getByRole('button', { name: 'Agregar entidad' }).click();
  await page.getByLabel('Nombre').fill('Fondo Demo');
  await page.getByLabel('Sitio web').fill('esto no es un sitio');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Escribe una dirección web válida')).toBeVisible();
  await page.getByLabel('Sitio web').fill('fondo.test');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await saved();
  await page.getByLabel('Buscar').fill('fondo demo');
  await expect(page.getByRole('link', { name: /fondo\.test/ })).toHaveAttribute('href', 'https://fondo.test');

  await user.open('Cuentas');
  await page.getByRole('button', { name: 'Agregar cuenta' }).click();
  await expect(page.locator('#entidades option[value="Banco de siempre"]')).toHaveCount(1);
  await page.getByLabel('Nombre').fill('Nómina Demo');
  await page.getByLabel('Entidad').fill('Banco de siempre');
  await page.getByLabel('Saldo inicial').fill('100000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Banco de siempre')).toBeVisible();

  await user.open('Entidades');
  await page.getByLabel('Mostrar').selectOption('mine');
  await page.getByRole('button', { name: 'Editar Banco de siempre' }).click();
  await page.getByRole('button', { name: 'Restablecer' }).click();
  await page.getByRole('button', { name: 'Confirmar: borrar mis cambios' }).click();
  await expect(page.getByText('Datos originales restablecidos')).toBeVisible();
  await user.open('Cuentas');
  await expect(page.locator('main').getByText('Banco de Bogotá')).toBeVisible();
});
