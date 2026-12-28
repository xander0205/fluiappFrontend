import { day, expect, money, test } from './base';

test('crédito: tipo propio, extracto con intereses por días, pago programado y desglose con mora', async ({ user, page }) => {
  const box = page.getByRole('dialog');
  const bank = await user.account('Banco Demo', 'BANK', 90_000_000);
  await user.open('Ajustes');
  await user.open('Tipos de crédito');
  await page.getByRole('button', { name: 'Agregar tipo' }).click();
  await box.getByLabel('Nombre').fill('Fondo de empleados');
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('button', { name: 'Editar Fondo de empleados' })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Hipotecario' }).click();
  await box.getByLabel('Ocultarlo').check();
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Hipotecario' })).toContainText('Oculto');
  await page.screenshot({ path: 'test-results/tipos.png', fullPage: true });

  // Registro básico: seis datos y la cuenta de pago.
  await user.open('Créditos');
  await page.getByRole('button', { name: 'Agregar crédito' }).click();
  await expect(box.getByLabel('Tipo de crédito').locator('option', { hasText: 'Hipotecario' })).toHaveCount(0);
  await box.getByLabel('Tipo de crédito').selectOption({ label: 'Fondo de empleados' });
  for (const [k, v] of Object.entries({ Nombre: 'Casa Demo', 'Cuánto debes hoy': '50.000.000', 'Cuota mensual': '1.000.000', 'Día de pago': String(new Date().getDate()), 'Tasa (%)': '12' })) await box.getByLabel(new RegExp('^' + k.replace(/[()%]/g, '\\$&'))).fill(v);
  await box.getByLabel('Modalidad de la tasa').selectOption('NMV');
  await box.getByLabel('Pagas desde').selectOption({ label: 'Banco Demo' });
  await page.screenshot({ path: 'test-results/credito.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await box.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/credito-celular.png' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);
  await expect(user.figure('Cuota mensual')).toHaveText(money(1_000_000));
  await page.screenshot({ path: 'test-results/credito-panel.png' });

  // Sin más pasos ya está en el presupuesto del año siguiente y en el flujo.
  const next = new Date().getFullYear() + 1;
  const nextYear = async () => {
    await user.open('Presupuesto');
    await page.getByRole('button', { name: 'Año', exact: true }).click();
    if (new Date().getMonth() !== 11) await page.getByRole('button', { name: 'Año siguiente' }).click();
    await expect(page.getByRole('heading', { name: String(next), exact: true })).toBeVisible();
  };
  await nextYear();
  await expect(page.getByRole('row', { name: /Cuota Casa Demo/ })).toContainText(money(12_000_000));
  await user.open('Flujo de caja');
  await expect(page.getByText('Cuota Casa Demo').first()).toBeVisible();

  // Pagar la cuota pide solo el valor; si sube, el desglose se acomoda.
  await user.open('Créditos');
  await page.getByRole('link', { name: 'Pagar cuota' }).click();
  await expect(box.getByLabel('Interés corriente')).toBeHidden();
  await expect(box.getByText(/bajan la deuda/)).toContainText(money(500_000));
  await box.getByLabel('Valor').fill('1.020.000');
  await page.screenshot({ path: 'test-results/credito-pago.png' });
  await box.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText(/Pagaste .*20\.000 más de lo presupuestado/)).toBeVisible();
  await user.open('Créditos');
  await expect(user.figure('Debes')).toHaveText(money(49_480_000));

  // Abono extra: baja la deuda completo y cambia la estimación del año siguiente cuando la persona lo pide.
  await page.getByRole('button', { name: 'Abono extra' }).click();
  await box.getByLabel('Valor').fill('46.480.000');
  await box.getByLabel('Sale de').selectOption({ label: 'Banco Demo' });
  await page.screenshot({ path: 'test-results/credito-abono.png' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box).toHaveCount(0);
  await expect(user.figure('Debes')).toHaveText(money(3_000_000));
  await user.open('Movimientos');
  await expect(page.getByText('Abono extra', { exact: true }).first()).toBeVisible();
  await nextYear();
  await expect(page.getByText('Tus créditos cambiaron')).toBeVisible();
  await page.screenshot({ path: 'test-results/credito-anual.png', fullPage: true });
  await page.getByRole('button', { name: 'Actualizar mis créditos' }).click();
  await expect(page.getByText('Tus créditos cambiaron')).toHaveCount(0);
  await expect(page.getByRole('row', { name: /Cuota Casa Demo/ })).not.toContainText(money(12_000_000));
  expect(bank).toBeTruthy();
});

test('crédito: el extracto indica que el banco cobra por días', async ({ user, page }) => {
  const box = page.getByRole('dialog');
  // Del 31 de julio al 31 de agosto hay 31 días: 100.000.000 × 12 % × 31/360 = 1.033.333,33.
  const now = new Date(), iso = `${now.getFullYear() - (now.getMonth() < 8 ? 1 : 0)}-08-31`;
  await user.open('Créditos');
  await page.getByRole('button', { name: 'Agregar crédito' }).click();
  await box.getByText('Más datos (opcional)').click();
  for (const [k, v] of Object.entries({ Nombre: 'Casa Demo', 'Cuánto debes hoy': '99.500.000', 'Fecha de ese saldo': iso, 'Tasa (%)': '12', 'Día de pago': '31', 'Abono a capital': '500.000', 'Interés corriente': '1.033.333,33', 'Seguros del pago': '90.000' })) await box.getByLabel(new RegExp('^' + k.replace(/[()%]/g, '\\$&'))).fill(v);
  await box.getByLabel('Modalidad de la tasa').selectOption('NMV');
  await box.getByRole('button', { name: 'Completar con este pago' }).click();
  await expect(box.getByRole('status')).toContainText('días reales, año de 360');
  await expect(box.getByLabel('Cuota mensual')).toHaveValue(/1\.623\.333,33/);
  await page.screenshot({ path: 'test-results/credito-mas.png' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(user.figure('Cuota mensual')).toHaveText(/1\.623\.333,33/);
});
