import { expect, test } from './base';

test('Ajustes: secciones, categorías y subcategorías', async ({ user, page }) => {
  const box = page.getByRole('dialog');
  await user.open('Ajustes');
  await expect(page).toHaveURL(/ajustes\/categorias$/);
  await page.getByRole('button', { name: 'Agregar subcategoría a Alimentación' }).click();
  await box.getByLabel('Nombre').fill('Restaurantes');
  await box.getByRole('button', { name: 'Guardar' }).click();
  const food = page.getByRole('list', { name: 'Subcategorías de Alimentación' });
  await expect(food).toContainText('Restaurantes');

  // Cambia el nombre y la mueve a otra principal.
  await page.getByRole('button', { name: 'Editar Restaurantes, de Alimentación' }).click();
  await box.getByLabel('Nombre').fill('Comer afuera');
  await box.getByLabel('Dentro de').selectOption({ label: 'Transporte y vehículo' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('list', { name: 'Subcategorías de Transporte y vehículo' })).toContainText('Comer afuera');
  await expect(food).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar Transporte y vehículo', exact: true }).click();
  await expect(box.getByText('no puede ir dentro de otra')).toBeVisible();
  await box.getByRole('button', { name: 'Cancelar' }).click();
  await page.screenshot({ path: 'test-results/categorias.png', fullPage: true });

  await page.getByRole('button', { name: 'Editar Comer afuera, de Transporte y vehículo' }).click();
  await box.getByRole('button', { name: 'Eliminar' }).click();
  await box.getByRole('button', { name: 'Confirmar: eliminar' }).click();
  await expect(page.getByText('Comer afuera')).toHaveCount(0);

  for (const [link, text] of [['Tipos de crédito', 'Hipotecario'], ['Reglas tributarias', '4x1000 (GMF)'], ['Perfil', 'Contraseña actual'], ['Planes', 'Familiar']]) {
    await user.open(link);
    await expect(page.locator('main').getByText(text).first()).toBeVisible();
  }
  await page.goto('/ajustes/perfil');
  await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeVisible();
});
