import { day, expect, money, test } from './base';

test('presupuesto del año: se crea con los recurrentes, avisa cuando un pago sube y compara mes a mes', async ({ user, page }) => {
  const box = page.getByRole('dialog');
  const bank = await user.account('Banco Demo', 'BANK', 90_000_000);
  const loan = await user.account('Casa Demo', 'LOAN', 50_000_000, { loan: { loanType: 'MORTGAGE', rate: 1, rateType: 'MV', remainingInstallments: 120, paymentDay: 5 } });
  const id = await user.api('POST', '/recurring', { kind: 'OBLIGATION', name: 'Hipoteca Demo', amount: 1_000_000, debtAccountId: loan, accountId: bank, frequency: 'MONTHLY', startDate: day(0), active: true });
  await user.api('POST', '/recurring', { kind: 'EXPENSE', name: 'Energía Demo', amount: 200_000, categoryId: await user.category('Servicios públicos y telecomunicaciones'), accountId: bank, frequency: 'MONTHLY', startDate: day(0), active: true });
  await user.open('Presupuesto');
  await page.getByRole('button', { name: 'Año', exact: true }).click();
  if (new Date().getMonth() === 11) await page.getByRole('button', { name: 'Año anterior' }).click();
  // Nadie pulsa nada: los recurrentes ya están en el mes.
  const month = page.getByRole('group', { name: 'Meses del año' }).getByRole('row').nth(new Date().getMonth() + 1);
  await expect(month).toContainText(money(1_200_000));
  await month.getByRole('button').click();
  for (const n of [/Energía Demo/, /Hipoteca Demo/]) await expect(box.getByRole('row', { name: n })).toBeVisible();
  await expect(box.getByText(/Total previsto/)).toContainText(money(1_200_000));
  await page.screenshot({ path: 'test-results/mes-detalle.png' });
  await box.getByRole('button', { name: 'Cerrar' }).click();

  await user.open('Recurrentes');
  await page.getByRole('row', { name: /Hipoteca Demo/ }).getByRole('button', { name: 'Lo pagué' }).first().click();
  await box.getByLabel('Valor').fill('1.050.000');
  await box.getByText('Desglose del extracto').click();
  await box.getByLabel('Interés corriente').fill('500.000');
  await box.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText(/Pagaste .*50\.000 más de lo presupuestado/)).toBeVisible();

  await user.open('Presupuesto');
  await page.getByRole('button', { name: 'Año', exact: true }).click();
  if (new Date().getMonth() === 11) await page.getByRole('button', { name: 'Año anterior' }).click();
  const row = page.getByRole('row', { name: /Hipoteca Demo/ });
  await expect(row).toContainText(/Pagas .*50\.000 más/);
  await expect(row).toContainText('Es el primer pago');
  await expect(page.getByText(/tus gastos van .*200\.000 por debajo del presupuesto/)).toBeVisible();
  await expect(page.getByRole('row', { name: /Energía Demo/ })).toContainText('Aún sin pagos para comparar');
  await page.screenshot({ path: 'test-results/anual.png', fullPage: true });
  await page.getByRole('button', { name: 'Servicios públicos y telecomunicaciones' }).click();
  await box.getByLabel('Valor por mes').fill('260.000');
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Categorías del año' }).getByRole('row', { name: /Servicios públicos y telecomunicaciones/ })).toContainText(money(260_000 * (12 - new Date().getMonth())));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await row.getByRole('button').click();
  await expect(box.getByRole('row', { name: /Pagado/ }).last()).toContainText(money(1_050_000));
  expect(await box.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/anual-celular.png' });
  expect(id).toBeTruthy();
});
