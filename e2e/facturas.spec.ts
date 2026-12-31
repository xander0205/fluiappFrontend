import { day, expect, test } from './base';

test('servicio público: período facturado, fecha límite y pago', async ({ user, page }) => {
  await user.account('Banco Demo', 'BANK', 500_000);
  const box = page.getByRole('dialog');
  await user.open('Recurrentes');
  await page.getByRole('button', { name: 'Agregar recurrente' }).click();
  await box.getByLabel('Tipo').selectOption({ label: 'Gasto' });
  for (const [k, v] of Object.entries({ Nombre: 'Celular Demo', Valor: '40.000', 'Factura desde': '2026-12-17', 'Fecha límite de pago': day(6) })) await box.getByLabel(k).first().fill(v);
  await box.getByLabel('Categoría').selectOption({ index: 1 });
  await box.getByLabel('Cuenta').selectOption({ label: 'Banco Demo' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Escribe desde y hasta cuándo va la factura')).toBeVisible();
  await box.getByLabel('Factura hasta').fill('2027-01-16');
  await box.screenshot({ path: 'test-results/factura.png' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);
  const row = page.getByRole('row', { name: /Celular Demo.*Lo pagué/ }).first();
  await expect(row).toContainText('Factura del 17 dic 2026 al 16 ene 2027');
  await expect(row).not.toContainText('Vencido');
  await page.getByRole('button', { name: 'Celular Demo' }).click();
  await expect(box.getByLabel('Factura hasta')).toHaveValue('2027-01-16');
  await expect(box.getByLabel('Deja de repetirse')).toHaveValue('');
  await box.getByRole('button', { name: 'Cerrar' }).click();
  await row.getByRole('button', { name: 'Lo pagué' }).click();
  await box.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Movimiento registrado')).toBeVisible();
  await expect(page.getByText('Factura del 17 dic 2026 al 16 ene 2027')).toHaveCount(0);
});
