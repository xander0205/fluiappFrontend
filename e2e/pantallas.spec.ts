import AxeBuilder from '@axe-core/playwright';
import { User, day, expect, test } from './base';

const PATHS = ['/', '/movimientos', '/recurrentes', '/cuentas', '/tarjetas', '/creditos', '/patrimonio', '/presupuesto', '/presupuesto#anual', '/metas', '/flujo', '/simuladores', '/reportes', '/importar', '/entidades', '/hogar', '/ajustes/categorias', '/ajustes/tipos-de-credito', '/ajustes/reglas-tributarias', '/ajustes/perfil', '/ajustes/planes'];

async function seed(u: User) {
  const bank = await u.account('Banco Demo', 'BANK', 2_400_000, { gmfApplies: true }), cash = await u.account('Efectivo Demo', 'CASH', 180_000), card = await u.card('Visa Demo', 850_000);
  await u.account('Vivienda Demo', 'LOAN', 86_000_000, { loan: { loanType: 'MORTGAGE', rate: 12.5, rateType: 'EA', remainingInstallments: 180, insurance: 62_000, paymentDay: 12 } });
  const cats = (await u.api('GET', '/categories')) as any[], out = cats.filter(c => c.kind === 'EXPENSE' && !c.parentId && !/4x1000/.test(c.name)), salary = cats.find(c => c.kind === 'INCOME').id;
  const spend = (amount: number, ago: number, i: number, from: string, description: string) => u.api('POST', '/transactions', { type: 'EXPENSE', amount, date: day(-ago), description, fromAccountId: from, categoryId: out[i % out.length].id });
  for (const ago of [0, 31]) await u.api('POST', '/transactions', { type: 'INCOME', amount: 4_800_000, date: day(-ago), description: 'Salario demo', toAccountId: bank, categoryId: salary });
  await spend(1_350_000, 0, 0, bank, 'Arriendo demo'); await spend(420_000, 1, 1, card, 'Mercado demo'); await spend(35_000, 0, 2, cash, 'Taxi demo'); await spend(260_000, 32, 3, bank, 'Servicios demo');
  await u.api('PUT', '/budgets', { month: day().slice(0, 7), categoryId: out[0].id, amount: 1_400_000 });
  await u.api('PUT', '/budgets', { month: day().slice(0, 7), categoryId: out[1].id, amount: 400_000 });
  const goal = await u.api('POST', '/pockets', { name: 'Fondo de emergencia demo', kind: 'GOAL', accountId: bank, targetAmount: 6_000_000, targetDate: day(300) });
  await u.api('POST', `/pockets/${goal.id ?? goal}/movements`, { direction: 'IN', amount: 900_000 });
  await u.api('POST', '/recurring', { kind: 'INCOME', name: 'Salario demo', amount: 4_800_000, categoryId: salary, accountId: bank, frequency: 'MONTHLY', startDate: day(6), reminderDays: 3, active: true });
  await u.api('POST', '/recurring', { kind: 'EXPENSE', name: 'Arriendo demo', amount: 1_350_000, categoryId: out[0].id, accountId: bank, frequency: 'MONTHLY', startDate: day(4), reminderDays: 3, active: true });
  await u.api('POST', '/assets', { name: 'Moto demo', kind: 'VEHICLE', isPrivate: false, value: 7_500_000, valuedOn: day() });
}

for (const [name, viewport, scheme] of [['escritorio', { width: 1280, height: 900 }, 'light'], ['celular', { width: 390, height: 844 }, 'light'], ['oscuro', { width: 1280, height: 900 }, 'dark']] as const) {
  test(`${name}: todas las pantallas sin errores, accesibles y sin desborde`, async ({ user, page }, info) => {
    test.slow();
    await seed(user);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    for (const path of PATHS) {
      await page.goto(path);
      if (path.endsWith('#anual')) { await page.getByRole('button', { name: 'Año', exact: true }).click(); await page.getByRole('button', { name: 'Presupuestar mis recurrentes' }).click(); await expect(page.getByRole('heading', { name: 'Cada compromiso' })).toBeVisible(); }
      await expect(page.locator('main h1')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main [role=alert]')).toHaveCount(0);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (extra > 0) found.push(`${path}: se desborda ${extra}px`);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      found.push(...axe.violations.map(v => `${path}: ${v.id} en ${v.nodes.slice(0, 3).map(x => x.target + ' ' + (x.any[0]?.message ?? '')).join(' | ')}`));
      await page.screenshot({ path: info.outputPath(`${name}${path.replaceAll('/', '-')}.png`), fullPage: true });
    }
    expect(found).toEqual([]);
  });
}
