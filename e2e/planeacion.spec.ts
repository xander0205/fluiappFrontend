import { readFile } from 'node:fs/promises';
import { day, expect, money, test } from './base';

test('flujo de caja: anuncia el déficit y cambia de plazo', async ({ user, page }) => {
  const bank = await user.account('Banco Demo', 'BANK', 100_000);
  await user.api('POST', '/recurring', { kind: 'EXPENSE', name: 'Arriendo Demo', amount: 400_000, categoryId: await user.firstCategory('EXPENSE'), accountId: bank, frequency: 'MONTHLY', startDate: day(5), reminderDays: 3, active: true });
  await page.reload();
  await expect(page.locator('.answer')).toContainText('podrían faltarte');
  await user.open('Flujo de caja');
  await expect(page.getByText('podrían faltarte hasta')).toContainText(money(300_000));
  await expect(user.figure('Sale')).toHaveText(money(400_000));
  await page.getByRole('button', { name: '90 días' }).click();
  await expect(user.figure('Sale')).toHaveText(money(1_200_000));
  await page.getByRole('button', { name: /^Avisos/ }).last().click();
  await expect(page.getByRole('dialog').locator('li').first()).toBeVisible();
});

test('importa un extracto CSV, marca errores y no duplica al repetir', async ({ user, page }) => {
  await user.account('Banco Demo', 'BANK', 500_000);
  const csv = `Fecha;Descripción;Valor\n${day(-3)};Pago nómina demo;1.500.000,00\n${day(-2)};Supermercado demo;-120.500,50\nsin-fecha;Fila dañada;-10\n`;
  const load = async () => {
    await page.getByLabel('Archivo').setInputFiles({ name: 'extracto.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByLabel('Cuenta de estos movimientos').selectOption({ label: 'Banco Demo' });
    await page.getByRole('button', { name: 'Ver movimientos' }).click();
    await expect(page.getByRole('heading', { name: '3 filas' })).toBeVisible();
  };
  await user.open('Importar');
  await load();
  await expect(page.getByRole('row', { name: /Fila dañada/ }).getByRole('checkbox')).toBeDisabled();
  for (const s of await page.getByLabel(/Categoría de la fila/).all()) await s.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Importar movimientos' }).click();
  await expect(page.getByText('2 movimientos')).toBeVisible();
  await page.getByRole('button', { name: 'Importar otro archivo' }).click();
  await load();
  await expect(page.getByText('Parece repetido')).toHaveCount(2);
  await user.open('Cuentas');
  await expect(user.figure('Saldo')).toHaveText(/1\.879\.499,5/);
});

test('importa un presupuesto con ingresos, gastos y tarjeta', async ({ user, page }) => {
  await user.account('Banco Demo', 'BANK', 500_000);
  await user.open('Importar');
  await page.getByLabel('Archivo').setInputFiles({ name: 'presupuesto.csv', mimeType: 'text/csv', buffer: Buffer.from('Ingresos;\nSalario Demo;3000\nTotal;3000\nGastos;\nInternet Demo;100\nCredito Vivienda Demo;900\nTotal;1000\n') });
  await page.getByLabel('Cuenta para pagos e ingresos').selectOption({ label: 'Banco Demo' });
  await expect(page.getByRole('textbox', { name: /^Nombre de la fila/ })).toHaveCount(3);
  for (const s of await page.getByLabel(/^Categoría de/).all()) if (await s.inputValue() === '' || /null/.test(await s.inputValue())) await s.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Importar lo seleccionado' }).click();
  await expect(page.getByText('3 recurrentes')).toBeVisible();
  await page.getByRole('link', { name: 'Revisar recurrentes' }).click();
  await expect(page.getByText('Sin deuda vinculada')).toBeVisible();
});

test('rechaza un archivo que no es una hoja de cálculo', async ({ user, page }) => {
  await user.open('Importar');
  await page.getByLabel('Archivo').setInputFiles({ name: 'falso.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('no soy un excel') });
  await expect(page.locator('.toast.isbad')).toBeVisible();
});

test('reportes: totales y archivos exportados', async ({ user, page }) => {
  const bank = await user.account('Banco Demo', 'BANK', 1_000_000);
  await user.api('POST', '/transactions', { type: 'INCOME', amount: 700_000, date: day(), description: 'Ingreso demo', toAccountId: bank, categoryId: await user.firstCategory('INCOME') });
  await user.api('POST', '/transactions', { type: 'EXPENSE', amount: 200_000, date: day(), description: '=2+2', fromAccountId: bank, categoryId: await user.firstCategory('EXPENSE') });
  await user.open('Reportes');
  await expect(page.getByRole('row', { name: /^Total/ })).toContainText(money(500_000));
  const download = async (name: string) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name }).click()]); return readFile((await d.path())!); };
  const csv = (await download('Movimientos (CSV)')).toString('utf8');
  expect(csv).toContain('Ingreso demo');
  expect(csv).not.toMatch(/[;,"\n]=2\+2/); // no queda como fórmula ejecutable
  for (const n of ['Movimientos (Excel)', 'Presupuestos (Excel)', 'Obligaciones (Excel)']) expect((await download(n)).subarray(0, 2).toString()).toBe('PK');
});

test('simuladores: abonos con un crédito propio y compra a cuotas', async ({ user, page }) => {
  await user.account('Credito Demo', 'LOAN', 10_000_000, { loan: { loanType: 'PERSONAL', rate: 24, rateType: 'EA', remainingInstallments: 36, insurance: 0, paymentDay: 5 } });
  await user.open('Simuladores');
  await page.getByLabel('Usar un crédito mío').selectOption({ label: 'Credito Demo' });
  await page.getByLabel('Abono extra cada mes').fill('200.000');
  await page.getByRole('button', { name: 'Calcular' }).click();
  await expect(page.getByRole('row', { name: /Reducir plazo/ })).toBeVisible();
  await expect(user.figure('Ahorro si reduces el plazo')).not.toHaveText(money(0));
  await page.getByLabel('Simulador').selectOption({ label: 'Compra con tarjeta' });
  await page.getByLabel('Valor de la compra').fill('1.200.000');
  await page.getByLabel('Tasa (%)').fill('25');
  for (const [i, v] of ['1', '6', '12'].entries()) await page.getByLabel('Cuotas').nth(i).fill(v);
  await page.getByRole('button', { name: 'Calcular' }).click();
  await expect(page.locator('tbody tr').first()).toContainText(money(1_200_000));
});
