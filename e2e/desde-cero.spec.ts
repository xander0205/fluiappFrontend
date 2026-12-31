import { day, expect, money, test } from './base';

test('desde cero: cuenta, tarjeta, recurrentes, presupuesto y gasto llegan al flujo de caja', async ({ user, page }) => {
  const box = page.getByRole('dialog');
  const save = async () => { await box.getByRole('button', { name: 'Guardar' }).click(); await expect(box).toHaveCount(0); };
  await user.open('Flujo de caja');
  await expect(page.getByText('No hay nada programado en este plazo')).toBeVisible();

  await user.open('Cuentas');
  await page.getByRole('button', { name: 'Agregar cuenta' }).click();
  await box.getByLabel('Nombre').fill('Nómina Demo');
  await box.getByLabel('Saldo inicial').fill('3.000.000');
  await save();
  await user.open('Tarjetas');
  await page.getByRole('button', { name: 'Agregar tarjeta' }).click();
  for (const [k, v] of Object.entries({ Nombre: 'Visa Demo', 'Deuda inicial': '400.000', 'Cupo total': '2.000.000', 'Fecha de corte del extracto': day(-8), 'Pagar hasta': day(10), 'Pago total': '400.000' })) await box.getByLabel(k).fill(v);
  await save();
  await user.open('Recurrentes');
  for (const [kind, name, value] of [['Ingreso', 'Salario Demo', '2.000.000'], ['Gasto', 'Arriendo Demo', '900.000']]) {
    await page.getByRole('button', { name: 'Agregar recurrente' }).click();
    await box.getByLabel('Tipo').selectOption({ label: kind });
    await box.getByLabel('Nombre').fill(name);
    await box.getByLabel('Valor', { exact: true }).fill(value);
    await box.getByLabel(/Primera fecha|Fecha límite de pago/).fill(day(5));
    await box.getByLabel('Categoría').selectOption({ label: kind === 'Gasto' ? 'Vivienda' : 'Salario' });
    await box.getByLabel(/^Cuenta/).selectOption({ label: 'Nómina Demo' });
    await save();
  }
  await user.open('Presupuesto');
  await page.getByRole('button', { name: 'Agregar categoría' }).click();
  await box.getByLabel('Categoría').selectOption({ label: 'Alimentación' });
  await box.getByLabel('Valor del mes').fill('500.000');
  await save();
  await user.open('Movimientos');
  await page.getByRole('button', { name: 'Registrar movimiento' }).click();
  await box.getByLabel('Valor').fill('100.000');
  await box.getByLabel('Descripción').fill('Mercado Demo');
  await box.getByLabel('Pagado con').selectOption({ label: 'Nómina Demo' });
  await box.getByLabel('Categoría').selectOption({ label: 'Alimentación' });
  await save();

  await user.open('Flujo de caja');
  await expect(user.figure('Disponible hoy')).toHaveText(money(2_900_000));
  await expect(user.figure('Gastos registrados')).toHaveText(money(100_000));
  await expect(user.figure('Te queda del presupuesto')).toHaveText(money(day(5).slice(0, 7) === day(0).slice(0, 7) ? 1_300_000 : 400_000));
  for (const n of [/Salario Demo/, /Arriendo Demo/, /Pago Visa Demo/, /Gastos del presupuesto/]) await expect(page.getByRole('row', { name: n }).first()).toBeVisible();
  await expect(user.figure('Sale')).toHaveText(money(1_700_000));
  await page.screenshot({ path: 'test-results/desde-cero.png', fullPage: true });
  await page.getByLabel(/Incluir lo que queda del presupuesto/).uncheck();
  await expect(user.figure('Sale')).toHaveText(money(1_300_000));
});
