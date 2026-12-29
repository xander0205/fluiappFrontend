import { PASSWORD, User, expect, newEmail, test } from './base';

test('registro: valida datos, crea la cuenta, sale y vuelve a entrar', async ({ page }) => {
  const u = new User(page);
  await page.goto('/crear-cuenta');
  await page.getByLabel('Nombre').fill('Persona Demo');
  await page.getByLabel('Correo').fill(u.email);
  await page.getByLabel('Contraseña').fill('corta');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('alert')).toContainText('al menos 10 caracteres');
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('alert')).toContainText('autorizar');
  await u.register();

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Entra a tu cuenta' })).toBeVisible();
  await page.goto('/movimientos');
  await expect(page).toHaveURL(/\/entrar$/);
  await page.getByLabel('Correo').fill(u.email);
  await page.getByLabel('Contraseña').fill('otra-clave-cualquiera');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Disponible hoy')).toBeVisible();
});

test('no permite registrar dos veces el mismo correo', async ({ user, page }) => {
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.goto('/crear-cuenta');
  await page.getByLabel('Nombre').fill('Otra');
  await page.getByLabel('Correo').fill(user.email.toUpperCase());
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/crear-cuenta/);
});

test('recupera la contraseña con el enlace del correo local', async ({ user, page, request }) => {
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByRole('link', { name: 'Olvidé mi contraseña' }).click();
  await page.getByLabel('Correo').fill(user.email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.locator('form [role=status]')).toContainText('recibirás un enlace');
  const mail = process.env['FLUIA_E2E_CORREO'] ?? 'http://localhost:8135';
  let link = '';
  await expect.poll(async () => {
    const found = await (await request.get(`${mail}/api/v1/search?query=${encodeURIComponent('to:' + user.email)}`)).json();
    if (!found.messages?.length) return '';
    const text = (await (await request.get(`${mail}/api/v1/message/${found.messages[0].ID}`)).json()).Text as string;
    return link = /https?:\S+#token=\S+/.exec(text)?.[0] ?? '';
  }).not.toBe('');
  await page.goto(new URL(link).pathname + new URL(link).hash);
  await page.getByLabel('Contraseña').fill('clave-ficticia-nueva');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.locator('form [role=status]')).toContainText('Tu contraseña cambió');
  await page.getByRole('link', { name: 'Volver a entrar' }).click();
  await page.getByLabel('Correo').fill(user.email);
  await page.getByLabel('Contraseña').fill('clave-ficticia-nueva');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Disponible hoy')).toBeVisible();
});

test('hogar compartido: invitación, rol de consulta, cuenta privada y aislamiento', async ({ user, page, browser }) => {
  await user.account('Banco Común', 'BANK', 1_000_000);
  await user.account('Ahorro Secreto', 'SAVINGS', 500_000, { isPrivate: true });
  const other = await browser.newContext(), guest = new User(await other.newPage(), newEmail('invitada'));
  await guest.register('Invitada Demo');
  expect((await guest.raw('GET', `/api/households/${user.hid}/accounts`)).status).toBe(404);

  await user.open('Hogar');
  await page.getByLabel('Correo').fill(guest.email);
  await page.getByLabel(/^Rol/).selectOption({ label: 'Solo consulta' });
  await page.getByRole('button', { name: 'Invitar' }).click();
  await expect(page.getByText(guest.email)).toBeVisible();
  await guest.open('Hogar');
  await guest.page.getByRole('button', { name: 'Aceptar' }).click();
  await guest.page.getByLabel('Hogar activo').selectOption(user.hid);
  await expect(guest.page.getByText('acceso de solo consulta')).toBeVisible();
  await guest.open('Cuentas');
  await expect(guest.page.getByRole('heading', { name: 'Banco Común' })).toBeVisible();
  await expect(guest.page.getByText('Ahorro Secreto')).toHaveCount(0);
  await expect(guest.page.getByRole('button', { name: 'Agregar cuenta' })).toHaveCount(0);
  await other.close();
});

test('un envío rechazado conserva la sesión', async ({ user, page }) => {
  const status = await page.evaluate(async hid => (await fetch(`/api/households/${hid}/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, user.hid);
  expect(status, 'sin el token de seguridad es 403, no una sesión vencida').toBe(403);
  await user.open('Cuentas');
});

test('el token de seguridad es estable durante la sesión y se renueva al salir', async ({ user, page }) => {
  const token = async () => (await page.context().cookies()).find(c => c.name === 'XSRF-TOKEN')?.value ?? '';
  const first = await token();
  expect(first).not.toBe('');
  // Consultas y envíos a la vez: antes algunos envíos salían con un token vencido.
  const statuses = await page.evaluate(async hid => {
    const send = (i: number) => fetch(`/api/households/${hid}/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': /XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '' }, body: JSON.stringify({ name: `Demo ${i}`, type: 'CASH', openingAmount: 1, openingDate: '2026-01-01' }) });
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => i % 2 ? send(i) : fetch('/api/households')));
    return all.map(r => r.status);
  }, user.hid);
  expect(statuses.filter(s => s >= 400)).toEqual([]);
  expect(await token()).toBe(first);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/entrar/);
  expect(await token()).not.toBe(first);
});
