import { Page, expect, test as base } from '@playwright/test';

export const PASSWORD = 'clave-ficticia-e2e';
export const day = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let n = 0;
export const newEmail = (name = 'demo') => `${name}.${process.pid}.${Date.now()}.${n++}@fluia.test`;

/** Persona ficticia con sesión iniciada. Prepara datos con la API para que cada prueba use la pantalla solo en lo que verifica. */
export class User {
  hid = '';
  constructor(readonly page: Page, readonly email = newEmail()) {}
  async raw(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
    return this.page.evaluate(async ([m, p, b]) => {
      const token = /XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
      const r = await fetch(p as string, { method: m as string, headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token) }, body: b === undefined ? undefined : JSON.stringify(b) });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    }, [method, path, body] as const);
  }
  async api(method: string, path: string, body?: unknown): Promise<any> {
    const r = await this.raw(method, `/api/households/${this.hid}${path}`, body);
    expect(r.status, `${method} ${path}: ${JSON.stringify(r.body)}`).toBeLessThan(300);
    return r.body;
  }
  async register(name = 'Persona Demo') {
    await this.page.goto('/crear-cuenta');
    await this.page.getByLabel('Nombre').fill(name);
    await this.page.getByLabel('Correo').fill(this.email);
    await this.page.getByLabel('Contraseña').fill(PASSWORD);
    await this.page.getByRole('checkbox').check();
    await this.page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(this.page.getByText('Empieza por tus cuentas')).toBeVisible();
    this.hid = (await this.raw('GET', '/api/households')).body[0].id;
  }
  async account(name: string, type: string, openingAmount: number, more: object = {}): Promise<string> {
    const id = await this.api('POST', '/accounts', { name, type, openingAmount, openingDate: day(-60), ...more });
    return typeof id === 'string' ? id : id.id;
  }
  card(name = 'Tarjeta Demo', debt = 0) { return this.account(name, 'CREDIT_CARD', debt, { card: { creditLimit: 5_000_000, cutDay: 15, dueDay: 5, annualRate: 25, monthlyFee: 0 } }); }
  async category(name: string): Promise<string> { return (await this.api('GET', '/categories')).find((c: any) => c.name === name)?.id ?? expect(null, `categoría ${name}`).not.toBeNull(); }
  async firstCategory(kind: string): Promise<string> { return (await this.api('GET', '/categories')).find((c: any) => c.kind === kind).id; }
  /** Navega sin recargar, como lo haría una persona. */
  async open(link: string) { const a = this.page.getByRole('navigation').getByRole('link', { name: link, exact: true }); await a.click(); await expect(a).toHaveAttribute('aria-current', 'page'); await expect(this.page.locator('main h1')).toBeVisible(); }
  figure(label: string) { return this.page.locator('.figure').filter({ has: this.page.getByText(label, { exact: true }) }).locator('strong').first(); }
}

export const test = base.extend<{ user: User; problems: string[] }>({
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
    await use(problems);
    expect(problems, 'errores en la consola del navegador').toEqual([]);
  }, { auto: true }],
  user: async ({ page }, use) => { const u = new User(page); await u.register(); await use(u); },
});
export { expect };
export const money = (v: number) => new RegExp('\\$\\s?' + new Intl.NumberFormat('es-CO').format(v).replace(/\./g, '\\.') + '(?!\\.?\\d)');
