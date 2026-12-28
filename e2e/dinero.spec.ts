import { day, expect, money, test } from './base';

test('cuentas, ingresos y gastos: saldo, 4x1000, efectivo sin negativos, edición y anulación', async ({ user, page }) => {
  await page.getByRole('link', { name: 'Crear una cuenta' }).click();
  await page.getByRole('button', { name: 'Agregar cuenta' }).click();
  const box = page.getByRole('dialog');
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(box.getByRole('alert')).toContainText('Escribe un nombre');
  await box.getByLabel('Nombre').fill('Banco Demo');
  await box.getByLabel('Saldo inicial').pressSequentially('1000000');
  await expect(box.getByLabel('Saldo inicial')).toHaveValue('1.000.000');
  await box.getByLabel('4x1000').check();
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(user.figure('Saldo')).toHaveText(money(1_000_000));
  await user.account('Efectivo Demo', 'CASH', 50_000);

  await user.open('Movimientos');
  const add = async (type: string, amount: string, text: string, account: [string, string], category: number) => {
    await page.getByRole('button', { name: 'Registrar movimiento' }).click();
    await box.getByRole('button', { name: type, exact: true }).click();
    await box.getByLabel('Valor').fill(amount);
    await box.getByLabel('Descripción').fill(text);
    await box.getByLabel(account[0]).selectOption({ label: account[1] });
    await box.getByLabel('Categoría').selectOption({ index: category });
    await box.getByRole('button', { name: 'Guardar' }).click();
  };
  await add('Ingreso', '2.000.000', 'Salario demo', ['Entra a', 'Banco Demo'], 1);
  await expect(page.getByRole('button', { name: 'Salario demo' })).toBeVisible();
  await add('Gasto', '500.000', 'Mercado demo', ['Pagado con', 'Banco Demo'], 1);
  await expect(page.getByText(/4x1000: \$\s?2\.000/)).toBeVisible();
  await expect(page.locator('p.muted', { hasText: 'gastos' })).toContainText(money(502_000));

  await add('Gasto', '60.000', 'Taxi demo', ['Pagado con', 'Efectivo Demo'], 1);
  await expect(page.locator('.toast.isbad')).toBeVisible(); // el efectivo no puede quedar negativo
  await box.getByLabel('Valor').fill('20.000');
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('button', { name: 'Taxi demo' })).toBeVisible();

  await page.getByRole('button', { name: 'Taxi demo' }).click();
  await box.getByRole('button', { name: 'Editar' }).click();
  await box.getByLabel('Valor').fill('30.000');
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row', { name: /Taxi demo/ })).toContainText('30.000');
  await page.getByRole('button', { name: 'Taxi demo' }).click();
  await box.getByLabel(/Adjuntar/).setInputFiles({ name: 'recibo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%recibo ficticio\n%%EOF') });
  await expect(box.getByRole('link', { name: 'recibo.pdf' })).toBeVisible();
  await box.getByRole('button', { name: 'Anular' }).click();
  await box.getByRole('button', { name: 'Sí, anular' }).click();
  await expect(page.getByRole('button', { name: 'Taxi demo' })).toHaveCount(0);

  await user.open('Cuentas');
  await expect(page.locator('.panel', { hasText: 'Banco Demo' })).toContainText(money(2_498_000));
  await expect(page.locator('.panel', { hasText: 'Efectivo Demo' })).toContainText(money(50_000));
});

test('una transferencia propia no es ingreso ni gasto', async ({ user, page }) => {
  const a = await user.account('Origen', 'BANK', 300_000), b = await user.account('Destino', 'SAVINGS', 0);
  await user.api('POST', '/transactions', { type: 'TRANSFER', amount: 100_000, date: day(), description: 'Paso demo', fromAccountId: a, toAccountId: b });
  await page.reload();
  await expect(user.figure('Ingresos')).toHaveText(money(0));
  await expect(user.figure('Gastos')).toHaveText(money(0));
  await expect(page.locator('.answer strong')).toHaveText(money(300_000));
});

test('tarjeta: la compra es gasto una sola vez y el pago baja la deuda', async ({ user, page }) => {
  await user.account('Banco Demo', 'BANK', 1_000_000);
  await user.open('Tarjetas');
  await page.getByRole('button', { name: 'Agregar tarjeta' }).click();
  const box = page.getByRole('dialog');
  for (const [k, v] of Object.entries({ Nombre: 'Visa Demo', 'Deuda inicial': '0', 'Cupo total': '2.000.000', 'Día de corte': '15', 'Día límite de pago': '5', 'Tasa efectiva anual (%)': '25' })) await box.getByLabel(k).fill(v);
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Visa Demo' })).toBeVisible();

  await user.open('Movimientos');
  await page.getByRole('button', { name: 'Registrar movimiento' }).click();
  await box.getByLabel('Valor').fill('600.000');
  await box.getByLabel('Descripción').fill('Nevera demo');
  await box.getByLabel('Pagado con').selectOption({ label: 'Visa Demo' });
  await box.getByLabel('Cuotas').fill('6');
  await box.getByLabel('Categoría').selectOption({ index: 1 });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row', { name: /Nevera demo/ })).toContainText('6 cuotas');
  await page.getByRole('button', { name: 'Registrar movimiento' }).click();
  await box.getByRole('button', { name: 'Pago de deuda' }).click();
  await box.getByLabel('Valor').fill('250.000');
  await box.getByLabel('Descripción').fill('Pago parcial demo');
  await box.getByLabel('Sale de').selectOption({ label: 'Banco Demo' });
  await box.getByLabel('Deuda que pagas').selectOption({ label: 'Visa Demo' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('row', { name: /Pago parcial demo/ })).toBeVisible();

  await user.open('Resumen');
  await expect(user.figure('Gastos')).toHaveText(money(600_000));
  await expect(user.figure('Deudas')).toHaveText(money(350_000));
  await expect(page.locator('.answer strong')).toHaveText(money(750_000));
});

test('crédito y obligación: solo el capital baja la deuda y la cuota se confirma una vez', async ({ user, page }) => {
  await user.account('Banco Demo', 'BANK', 5_000_000);
  await user.open('Créditos');
  await page.getByRole('button', { name: 'Agregar crédito' }).click();
  const box = page.getByRole('dialog');
  await box.getByText('Más datos (opcional)').click();
  for (const [k, v] of Object.entries({ Nombre: 'Moto Demo', 'Cuánto debes hoy': '3.000.000', 'Tasa (%)': '20', 'Cuotas que faltan': '12', 'Seguros por mes': '10.000', 'Día de pago': '10' })) await box.getByLabel(k, { exact: true }).or(box.getByLabel(new RegExp('^' + k.replace(/[()%]/g, '\\$&')))).first().fill(v);
  await box.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Tabla de pagos' }).click();
  await expect(box.locator('tbody tr')).toHaveCount(12);
  await expect(box.locator('tbody tr').last()).toContainText(money(0));
  await box.getByRole('button', { name: 'Cerrar' }).click();

  await user.open('Recurrentes');
  await page.getByRole('button', { name: 'Agregar recurrente' }).click();
  await box.getByLabel('Tipo').selectOption({ label: 'Pago de deuda' });
  await box.getByLabel('Nombre').fill('Cuota Moto');
  await box.getByLabel('Valor', { exact: true }).fill('300.000');
  await box.getByLabel('Primera fecha').fill(day(-2));
  await box.getByLabel('Deuda que paga').selectOption({ label: 'Moto Demo' });
  await box.getByLabel('Cuenta').selectOption({ label: 'Banco Demo' });
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Vencido')).toBeVisible();
  await page.getByRole('button', { name: 'Lo pagué' }).first().click();
  await box.getByText('Desglose del extracto').click();
  await box.getByLabel('Interés corriente').fill('45.000');
  await box.getByLabel('Seguros').fill('10.000');
  await box.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Vencido')).toHaveCount(0);
  await expect(page.getByText('Movimiento registrado')).toBeVisible();

  await user.open('Créditos');
  await expect(user.figure('Debes')).toHaveText(money(2_755_000));
  await user.open('Resumen');
  await expect(user.figure('Gastos')).toHaveText(money(55_000));
});

test('presupuesto excedido y meta con dinero reservado que no es gasto', async ({ user, page }) => {
  const bank = await user.account('Banco Demo', 'BANK', 1_000_000);
  await user.open('Presupuesto');
  await page.getByRole('button', { name: 'Agregar categoría' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Categoría').selectOption({ index: 1 });
  await box.getByLabel('Valor del mes').fill('100.000');
  await box.getByRole('button', { name: 'Guardar' }).click();
  await expect(user.figure('Presupuestado')).toHaveText(money(100_000));
  const category = (await user.api('GET', `/budgets?month=${day().slice(0, 7)}`)).rows[0].categoryId;
  await user.api('POST', '/transactions', { type: 'EXPENSE', amount: 130_000, date: day(), description: 'Exceso demo', fromAccountId: bank, categoryId: category });
  await user.open('Bolsillos y metas');
  await user.open('Presupuesto');
  await expect(page.getByText('Te pasaste por')).toBeVisible();
  await expect(page.getByText('Excedido')).toBeVisible();

  await user.open('Bolsillos y metas');
  await page.getByRole('button', { name: 'Crear bolsillo o meta' }).click();
  await box.getByLabel('Nombre').fill('Viaje Demo');
  await box.getByLabel('Cuenta donde está el dinero').selectOption({ label: 'Banco Demo' });
  await box.getByRole('textbox', { name: 'Valor objetivo' }).fill('500.000');
  await box.getByLabel('Fecha esperada').fill(day(180));
  await box.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Aportar' }).click();
  await box.getByLabel('Valor').fill('900.000');
  await box.getByRole('button', { name: 'Aportar' }).click();
  await expect(page.locator('.toast.isbad')).toBeVisible(); // supera lo disponible
  await box.getByLabel('Valor').fill('200.000');
  await box.getByRole('button', { name: 'Aportar' }).click();
  await expect(page.locator('section.panel', { hasText: 'Viaje Demo' })).toContainText('40 %');
  await user.open('Resumen');
  await expect(page.locator('.answer strong')).toHaveText(money(670_000));
  await expect(user.figure('Gastos')).toHaveText(money(130_000));
});
