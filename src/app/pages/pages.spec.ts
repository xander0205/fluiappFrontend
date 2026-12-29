import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../core/api';
import { Category, Household } from '../core/models';
import { Session } from '../core/session';
import { Toasts } from '../ui/ui';
import { AccountsPage } from './accounts';
import { BudgetYearView } from './budget-year';
import { CardPeriod } from './card-period';
import { InstitutionsPage } from './institutions';
import { RecurringPage } from './recurring';
import { SimulatorsPage, TOOLS } from './simulators';
import { dueAfter, statementError } from './statement';
import { TxnForm, categoryOptions } from './txn-form';

const account = (id: string, type: string, more = {}) => ({ id, name: id, type, balance: 100, available: 100, reserved: 0, debt: 0, archived: false, card: null, loan: null, ...more });
const ACCOUNTS = [account('banco', 'BANK'), account('visa', 'CREDIT_CARD'), account('hipoteca', 'LOAN', { debt: 1000 })];
const CATEGORIES = [{ id: 'c1', parentId: null, kind: 'EXPENSE', name: 'Hogar', systemCode: null, archived: false }, { id: 'c2', parentId: 'c1', kind: 'EXPENSE', name: 'Arriendo', systemCode: null, archived: false }, { id: 'c3', parentId: null, kind: 'INCOME', name: 'Salario', systemCode: null, archived: false }] as Category[];
const PEOPLE = [{ userId: 'u1', fullName: 'Ana' }, { userId: 'u2', fullName: 'Luis' }, { userId: 'u3', fullName: 'Eva' }];
const bank = (key: string, name: string, more = {}) => ({ key, name, own: false, edited: false, kind: 'BANK', legalName: null, taxId: null, website: null, phone: null, notes: null, hidden: false, ...more });
const INSTITUTIONS = [bank('1-1', 'Banco Demo', { taxId: '860.002.964-4' }), bank('1-2', 'Cooperación Única', { edited: true }), bank('1-3', 'Banco Oculto', { hidden: true })];

describe('pantallas', () => {
  const post = vi.fn();
  beforeEach(() => {
    post.mockReset().mockResolvedValue({ id: 't1', gmf: 0, warnings: [] });
    const get = async (path: string) => path === '/accounts' ? ACCOUNTS : path === '/categories' ? CATEGORIES : path === '/members' ? PEOPLE : path === '/institutions' ? INSTITUTIONS : path.startsWith('/budgets/years') ? { year: 2027, currentMonth: 0, missing: 0, expenseDifference: 0, expenseEstimated: 0, months: [], commitments: [], categories: [] } : path.endsWith('/statements') ? { current: null, charged: 0, charges: [], upcoming: [], missing: null, statements: [] } : [];
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: Api, useValue: { get, post, url: (p: string) => p } }] });
    TestBed.inject(Session).households.set([{ id: 'h', name: 'Casa', role: 'OWNER' } as Household]);
  });
  const render = async <T>(type: Type<T>, inputs: Record<string, unknown> = {}) => {
    const f = TestBed.createComponent(type);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    await f.whenStable(); await f.whenStable();
    return f;
  };

  it('no envía un movimiento incompleto', async () => {
    const f = await render(TxnForm);
    await f.componentInstance.save();
    expect(f.componentInstance.error()).toContain('mayor que cero');
    expect(post).not.toHaveBeenCalled();
  });
  it('reparte un gasto compartido sin perder centavos y con clave de idempotencia', async () => {
    const f = await render(TxnForm);
    f.componentInstance.form.patchValue({ amount: 100, description: 'Mercado', fromAccountId: 'banco', categoryId: 'c2', split: true });
    await f.componentInstance.save();
    const [path, body, headers] = post.mock.calls[0];
    expect(path).toBe('/transactions');
    expect(body.shares.map((s: { amount: number }) => s.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(headers['Idempotency-Key']).toHaveLength(32);
  });
  it('una transferencia no lleva categoría', async () => {
    const f = await render(TxnForm);
    f.componentInstance.setType('TRANSFER');
    f.componentInstance.form.patchValue({ amount: 10, description: 'Paso', fromAccountId: 'banco', toAccountId: 'banco', categoryId: 'c2' });
    await f.componentInstance.save();
    expect(post.mock.calls[0][1]).toMatchObject({ type: 'TRANSFER', categoryId: null });
  });
  it('las subcategorías muestran su grupo', () => expect(categoryOptions(CATEGORIES, 'EXPENSE').map(c => c.label).join('|')).toMatch(/Hogar.*Arriendo/));
  it.each([['money', 'banco'], ['card', 'visa'], ['loan', 'hipoteca']])('la vista %s solo lista lo suyo', async (kind, name) => {
    const f = await render(AccountsPage, { kind });
    expect(f.componentInstance.list().map(a => a.id)).toEqual([name]);
    expect(f.nativeElement.textContent).toContain(name);
  });
  it('un extracto incompleto no se envía, ni al crear la tarjeta ni después', async () => {
    const page = (await render(AccountsPage, { kind: 'card' })).componentInstance;
    page.create();
    page.form.patchValue({ name: 'Visa', openingAmount: 0, creditLimit: 100, stTotal: 50 });
    await page.save();
    expect(page.error()).toContain('extracto');
    const period = (await render(CardPeriod, { card: ACCOUNTS[1] })).componentInstance;
    period.edit(null);
    await period.save();
    expect(period.error()).toContain('fecha de corte');
    expect(post).not.toHaveBeenCalled();
  });
  it.each([['2026-12-24', 10, '2027-01-10'], ['2026-12-10', 28, '2026-12-28'], ['2026-12-24', 24, '2027-01-24'], ['2027-01-31', 31, '2027-02-28'], ['2026-12-24', null, ''], ['', 10, ''], ['0002-12-24', 10, '']])('con corte %s y día límite %s se paga hasta %s', (cut, day, due) => expect(dueAfter(cut as string, day as number | null)).toBe(due));
  it('señala el campo del extracto por corregir y propone la fecha', () => {
    const v = { cutDate: '2026-11-24', periodStart: '', dueDate: '2026-11-24', total: 100, minimum: 10 };
    expect(statementError(v, 10)).toEqual({ field: 'dueDate', message: 'Debe ser después del corte, hasta 60 días. Con tu día límite de pago sería el 10 dic 2026.' });
    expect(statementError({ ...v, dueDate: '2026-12-10' }, 10)).toBeNull();
    expect(statementError({ ...v, dueDate: '2027-01-24' }, 10)?.field).toBe('dueDate');
    expect(statementError({ ...v, dueDate: '2026-12-10', periodStart: '2026-11-25' }, 10)?.field).toBe('periodStart');
    expect(statementError({ ...v, dueDate: '2026-12-10', minimum: 101 }, 10)?.field).toBe('minimum');
    expect(statementError({ ...v, cutDate: '2999-01-01', dueDate: '2999-01-10' }, 10)?.field).toBe('cutDate');
  });
  it('la fecha límite propuesta no reemplaza la que escribió la persona', async () => {
    const { controls: c } = (await render(AccountsPage, { kind: 'card' })).componentInstance.form;
    c.stCut.setValue('2026-11-24'); c.dueDay.setValue(10);
    expect(c.stDue.value).toBe('2026-12-10');
    c.stDue.setValue('2026-12-12'); c.stDue.markAsDirty();
    c.dueDay.setValue(15);
    expect(c.stDue.value).toBe('2026-12-12');
  });
  it('solo un gasto con tarjeta se registra solo', async () => {
    const page = (await render(RecurringPage)).componentInstance;
    page.edit(null);
    page.form.patchValue({ name: 'Gimnasio', amount: 80, accountId: 'visa', autoPost: true });
    await page.save();
    expect(post).not.toHaveBeenCalled();
    page.form.patchValue({ categoryId: 'c1' });
    await page.save();
    expect(post.mock.calls[0][1]).toMatchObject({ autoPost: true, accountId: 'visa' });
    page.form.patchValue({ accountId: 'banco' });
    await page.save();
    expect(post.mock.calls[1][1]).toMatchObject({ autoPost: false });
  });
  it('dice si un compromiso sube, baja o sigue igual', async () => {
    const page = (await render(BudgetYearView)).componentInstance;
    const c = (more: object) => ({ kind: 'OBLIGATION', budgeted: 1000, actual: 1050, difference: 50, change: 50, changePercent: 5, ...more }) as never;
    expect(page.versus(c({}))).toMatch(/Pagas .*50 más/);
    expect(page.trend(c({}))).toMatch(/Subió .*50 \(5 %\)/);
    expect(page.versus(c({ difference: 0 }))).toBe('Pagas lo presupuestado');
    expect(page.trend(c({ change: 0 }))).toBe('Igual que el anterior');
    expect(page.versus(c({ difference: null }))).toContain('sin pagos');
    expect(page.worse(c({ kind: 'INCOME' }), 50)).toBe(false);
  });
  it('el último pago completa la cuota y la forma de cobrar intereses', async () => {
    const page = (await render(AccountsPage, { kind: 'loan' })).componentInstance;
    page.create();
    await page.check();
    expect(page.checked()?.ok).toBe(false);
    expect(post).not.toHaveBeenCalled();
    page.form.patchValue({ openingAmount: 99_500_000, rate: 12, rateType: 'NMV', paymentDay: 5, payPrincipal: 500_000, payInterest: 1_033_333.33, payInsurance: 90_000 });
    post.mockResolvedValue({ installment: 1_533_333.33, matches: ['DAYS_360'] });
    await page.check();
    expect(page.form.value).toMatchObject({ quota: 1_623_333.33, insurance: 90_000, dayCount: 'DAYS_360' });
    post.mockResolvedValue({ installment: 1_533_333.33, matches: [] });
    await page.check();
    expect(page.checked()?.text).toContain('no coincide');
  });
  it('un crédito básico manda la cuota sin seguros y pide programarla', async () => {
    const page = (await render(AccountsPage, { kind: 'loan' })).componentInstance;
    page.create();
    page.form.patchValue({ name: 'Casa', openingAmount: 1000, paymentDay: 5, rate: 1 });
    await page.save();
    expect(page.error()).toContain('cuota mensual');
    page.form.patchValue({ quota: 100.3, insurance: 0.1 });
    await page.save();
    expect(post.mock.calls[0][1].loan).toMatchObject({ installment: 100.2, remainingInstallments: null, schedulePayment: true });
  });
  it('un pago menor que el desglose calculado no se rechaza', async () => {
    const page = (await render(RecurringPage)).componentInstance;
    page.paying.set({ recurringId: 'r', dueDate: '2027-01-05', kind: 'OBLIGATION' } as never);
    page.pay.patchValue({ amount: 60, accountId: 'banco', debtAccountId: 'hipoteca', interest: 80, insurance: 10 });
    page.estimated.set(true);
    await page.confirm();
    expect(post.mock.calls[0][1]).toMatchObject({ amount: 60, interest: 50, insurance: 10 });
  });
  it('la mora se suma al interés sin perder centavos', async () => {
    const page = (await render(RecurringPage)).componentInstance;
    page.pay.patchValue({ amount: 1000.3, interest: 100.1, lateInterest: 0.2, insurance: 50, fees: null });
    expect(page.principal()).toBe(850);
  });
  it('filtra entidades sin tildes, por NIT y por estado', async () => {
    const page = (await render(InstitutionsPage)).componentInstance;
    const names = (v: object) => { page.filter.reset(v); page.sync(); return page.rows().map(i => i.name); };
    expect(names({})).toEqual(['Banco Demo', 'Cooperación Única']);
    expect(names({ q: 'cooperacion unica' })).toEqual(['Cooperación Única']);
    expect(names({ q: '860002964' })).toEqual(['Banco Demo']);
    expect(names({ show: 'mine' })).toEqual(['Cooperación Única']);
    expect(names({ show: 'hidden' })).toEqual(['Banco Oculto']);
  });

  it('no ofrece las entidades ocultas al agregar una cuenta y exige el nombre de una nueva', async () => {
    expect((await render(AccountsPage, { kind: 'money' })).componentInstance.institutions().map(i => i.name)).toEqual(['Banco Demo', 'Cooperación Única']);
    const page = (await render(InstitutionsPage)).componentInstance;
    page.open(null);
    await page.save();
    expect(page.error()).toContain('nombre');
    expect(post).not.toHaveBeenCalled();
  });

  it('el simulador avisa qué dato falta', async () => {
    const f = await render(SimulatorsPage), show = vi.spyOn(TestBed.inject(Toasts), 'show');
    await f.componentInstance.run();
    expect(show).toHaveBeenCalledWith('Falta el dato «Saldo de la deuda»', true);
    expect(post).not.toHaveBeenCalled();
  });
  it.each(TOOLS.map(t => t.id))('el simulador %s dibuja sus campos', async id => {
    const f = await render(SimulatorsPage);
    f.componentInstance.choose(id);
    await f.whenStable();
    expect(f.nativeElement.querySelectorAll('form input, form select').length).toBeGreaterThanOrEqual(TOOLS.find(t => t.id === id)!.fields.length);
  });
});
