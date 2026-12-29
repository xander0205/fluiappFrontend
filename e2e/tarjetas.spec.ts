import { day, expect, money, test } from './base';

test('tarjeta: extracto al registrarla, gimnasio automático, uso manual y pago del período', async ({ user, page }) => {
  await user.account('Banco Demo', 'BANK', 1_000_000);
  const box = page.getByRole('dialog');
  await user.open('Tarjetas');
  await page.getByRole('button', { name: 'Agregar tarjeta' }).click();
  for (const [k, v] of Object.entries({ Nombre: 'Visa Demo', 'Deuda inicial': '400.000', 'Cupo total': '2.000.000', 'Fecha de corte del extracto': day(-8), 'Pagar hasta': day(10), 'Pago total': '300.000', 'Pago mínimo': '50.000' })) await box.getByLabel(k).fill(v);
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/Paga hasta el .* del extracto/)).toContainText(money(300_000));

  await page.getByRole('button', { name: 'Período y cobros' }).click();
  await expect(box.getByText('Aún no hay cobros en este período.')).toBeVisible();
  await box.getByRole('link', { name: 'Agregar cobro mensual' }).click();
  await expect(box.getByRole('heading', { name: 'Agregar recurrente' })).toBeVisible();
  await box.getByLabel('Nombre').fill('Gimnasio Demo');
  await box.getByLabel('Valor', { exact: true }).fill('80.000');
  await box.getByLabel('Categoría').selectOption({ index: 1 });
  await expect(box.getByLabel(/Se cobra solo a la tarjeta/)).toBeChecked();
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row', { name: /Gimnasio Demo.*Automático.*Visa Demo/ })).toBeVisible();

  await user.open('Tarjetas');
  await page.getByRole('button', { name: 'Período y cobros' }).click();
  await expect(box.getByRole('row', { name: /Gimnasio Demo/ }).first()).toContainText(money(80_000));
  await box.getByRole('button', { name: 'Registrar un uso' }).click();
  await expect(box.getByLabel('Pagado con')).toHaveValue(/.+/);
  await box.getByLabel('Valor').fill('20.000');
  await box.getByLabel('Descripción').fill('Farmacia demo');
  await box.getByLabel('Categoría').selectOption({ index: 1 });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);
  await page.getByRole('button', { name: 'Período y cobros' }).click();
  await expect(user.figure('Cobrado en este período')).toHaveText(money(100_000));
  await box.getByRole('button', { name: 'Registrar pago' }).click();
  await expect(box.getByLabel('Valor')).toHaveValue('300.000');
  await box.getByLabel('Sale de').selectOption({ label: 'Banco Demo' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);
  await expect(user.figure('Debes')).toHaveText(money(200_000));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Período y cobros' }).click();
  await expect(box.getByText('Pagado', { exact: true })).toBeVisible();
  expect(await box.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await box.screenshot({ path: 'test-results/tarjeta-periodo.png' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await box.screenshot({ path: 'test-results/tarjeta-periodo-ancho.png' });
});

test('tarjeta: propone la fecha límite y señala la que no cuadra', async ({ user, page }) => {
  const box = page.getByRole('dialog'), due = box.getByLabel('Pagar hasta');
  await user.open('Tarjetas');
  await page.getByRole('button', { name: 'Agregar tarjeta' }).click();
  const cut = day(-4), pay = day(12);
  for (const [k, v] of Object.entries({ Nombre: 'Tienda Demo', 'Deuda inicial': '400.000', 'Cupo total': '2.000.000', 'Día de corte': String(+cut.slice(8)), 'Día límite de pago': String(+pay.slice(8)), 'Fecha de corte del extracto': cut, 'Pago total': '300.000' })) await box.getByLabel(k).fill(v);
  await expect(due).toHaveValue(pay);
  await due.fill(cut);
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box.getByRole('alert')).toContainText('Debe ser después del corte');
  await expect(due).toBeFocused();
  await box.screenshot({ path: 'test-results/tarjeta-fecha.png' });
  await due.fill(pay);
  await expect(box.getByRole('alert')).toHaveCount(0);
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);

  await page.getByRole('button', { name: 'Período y cobros' }).click();
  await box.getByRole('button', { name: 'Registrar extracto' }).click();
  await box.getByLabel('Fecha de corte').fill(day(-34));
  await expect(due).not.toHaveValue('');
  await box.getByLabel('Pago total').fill('100.000');
  await due.fill(day(-34));
  await box.getByRole('button', { name: 'Guardar extracto' }).click();
  await expect(box.getByRole('alert')).toContainText('Debe ser después del corte');
});
